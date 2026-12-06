import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowRight,
  Bookmark,
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Flag,
  Image as ImageIcon,
  LockKeyhole,
  MapPin,
  Share2,
} from 'lucide-react'
import { Button, Card, Img, StatusPill } from '../components/ui.jsx'
import { fetchClaimContext, submitClaim } from '../data/claimsApi.js'
import { fetchItem } from '../data/itemsApi.js'
import { useSession } from '../lib/Session.jsx'
import { useRefreshable } from '../lib/useRefreshable.js'
import { claimEligibility, todayLocal } from '../lib/workflow.js'

function optionalText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function formatDateLong(iso) {
  const value = optionalText(iso)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Date unavailable'
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return 'Date unavailable'
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function ItemPhoto({ item }) {
  const sources = [...new Set([item.heroImage, item.hero_image, item.image].map(optionalText).filter(Boolean))]
  const [failedSources, setFailedSources] = useState([])
  const [loadedSource, setLoadedSource] = useState('')
  const source = sources.find((candidate) => !failedSources.includes(candidate))

  return (
    <div className="flex flex-col gap-3">
      {source ? (
        <Img
          key={source}
          src={source}
          alt={item.name}
          onLoad={() => setLoadedSource(source)}
          onError={() => setFailedSources((previous) => [...previous, source])}
          className="h-[260px] w-full rounded-xl sm:h-[374px]"
        />
      ) : (
        <div
          role="img"
          aria-label={`No photo available for ${item.name}`}
          className="flex h-[260px] w-full flex-col items-center justify-center gap-3 rounded-xl bg-chip text-muted sm:h-[374px]"
        >
          <ImageIcon size={32} aria-hidden="true" />
          <span className="text-sm">No photo available</span>
        </div>
      )}
      {source && loadedSource === source && (
        <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
          <ImageIcon size={13} aria-hidden="true" />
          Item photograph
        </p>
      )}
    </div>
  )
}

const SAVED_ITEMS_KEY = 'retrace:saved-items'

function readSavedItems() {
  try {
    const value = JSON.parse(localStorage.getItem(SAVED_ITEMS_KEY) || '[]')
    return Array.isArray(value) ? value.filter((entry) => entry && typeof entry === 'object') : []
  } catch {
    return []
  }
}

function Fact({ icon: Icon, label, value }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-chip text-brand">
        <Icon size={17} />
      </span>
      <div className="flex min-w-0 flex-col gap-[5px]">
        <span className="text-[11px] text-muted">{label}</span>
        <span className="text-[13px] text-ink">{value}</span>
      </div>
    </div>
  )
}

function CustodyPill({ status }) {
  const labels = {
    pending_turnover: 'Pending turnover',
    in_custody: 'In office custody',
    claimed: 'Released',
  }
  return <span className="inline-flex items-center rounded-full bg-chip px-2.5 py-[5px] text-[11px] text-ink">{labels[status] ?? status}</span>
}

export default function ItemDetails() {
  const { id } = useParams()
  return <ItemDetailsContent key={id} id={id} />
}

function ItemDetailsContent({ id }) {
  const { user, loading: sessionLoading } = useSession()
  const resource = useRefreshable(async () => {
    const item = await fetchItem(id)
    let context = null
    let contextError = ''
    if (item?.status === 'found' && user) {
      try { context = await fetchClaimContext(id, user.id) }
      catch { contextError = 'Unable to check your claim eligibility. Please retry.' }
    }
    return { item, context, contextError }
  }, `item:${id}:${user?.id ?? 'public'}`, { enabled: !sessionLoading })
  const { item, context, contextError } = resource.data ?? {}
  const loading = resource.loading || sessionLoading
  const loadError = resource.error
  const [saved, setSaved] = useState(() => readSavedItems().some((savedItem) => savedItem.id === id))
  const [copied, setCopied] = useState(false)
  const [claimOpen, setClaimOpen] = useState(false)
  const [submittedClaim, setSubmittedClaim] = useState(null)
  const submitLock = useRef(false)
  const [claimForm, setClaimForm] = useState({ lostPlace: '', lostDate: '', lostTime: '', identifyingDetails: '', evidence: null })
  const [claimError, setClaimError] = useState('')
  const [claimNotice, setClaimNotice] = useState('')
  const [claimSubmitting, setClaimSubmitting] = useState(false)
  const shareFeedback = useRef(null)
  useEffect(() => {
    const feedback = { active: true, timer: null }
    shareFeedback.current = feedback
    setCopied(false)
    return () => {
      feedback.active = false
      clearTimeout(feedback.timer)
    }
  }, [id])

  useEffect(() => { setSubmittedClaim(null) }, [resource.data])

  if (loading) return <p role="status" className="text-sm text-muted">Loading item...</p>
  if (loadError) return <p role="alert" className="text-sm text-red-700">{loadError}</p>

  if (!item) {
    return (
      <Card className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-14 text-center">
        <h1 className="text-xl font-semibold text-ink">We couldn’t find that item.</h1>
        <p className="text-sm text-muted">It may have been collected or removed.</p>
        <Button as={Link} to="/browse">Back to browse</Button>
      </Card>
    )
  }

  const found = item.status === 'found'
  const reportedDate = formatDateLong(item.date)
  const detailPlace = optionalText(item.detailPlace) || optionalText(item.detail_place) || optionalText(item.place) || 'Location not provided'
  const collectionPoint = optionalText(item.collectionPoint) || optionalText(item.collection_point)
  const hours = optionalText(item.hours)

  const claimable = found && ['pending_turnover', 'in_custody'].includes(item.custody_status) && !item.claimed_at
  const claimContext = { ...context, claims: submittedClaim ? [submittedClaim, ...(context?.claims ?? [])] : context?.claims }
  const eligibility = claimEligibility(item, claimContext)
  const existingClaim = eligibility.active ?? context?.claims?.[0]
  const canSubmit = Boolean(user && context && eligibility.allowed && !contextError)

  const share = async () => {
    const url = window.location.href
    const feedback = shareFeedback.current
    try {
      if (navigator.share) await navigator.share({ title: item.name, url })
      else {
        await navigator.clipboard.writeText(url)
        if (!feedback?.active) return
        clearTimeout(feedback.timer)
        setCopied(true)
        feedback.timer = setTimeout(() => {
          feedback.timer = null
          if (feedback.active) setCopied(false)
        }, 2000)
      }
    } catch {
      /* user cancelled */
    }
  }

  const toggleSaved = () => {
    const savedItems = readSavedItems()
    const nextSaved = !saved
    const nextItems = nextSaved
      ? [...savedItems.filter((savedItem) => savedItem.id !== item.id), item]
      : savedItems.filter((savedItem) => savedItem.id !== item.id)
    try {
      localStorage.setItem(SAVED_ITEMS_KEY, JSON.stringify(nextItems))
      setSaved(nextSaved)
    } catch (error) {
      console.error('Unable to save item:', error)
    }
  }

  const updateClaim = (key) => (event) => {
    setClaimForm((current) => ({ ...current, [key]: key === 'evidence' ? event.target.files?.[0] ?? null : event.target.value }))
    setClaimError('')
  }

  const submit = async (event) => {
    event.preventDefault()
    if (submitLock.current || !canSubmit) return
    submitLock.current = true
    setClaimSubmitting(true)
    setClaimError('')
    setClaimNotice('')
    try {
      if (claimForm.evidence && (!/^image\/(jpeg|png)$/.test(claimForm.evidence.type) || claimForm.evidence.size > 5 * 1024 * 1024)) {
        throw new Error('Supporting evidence must be a JPG or PNG smaller than 5 MB.')
      }
      const claim = await submitClaim({ itemId: item.id, ...claimForm })
      setSubmittedClaim(claim)
      setClaimOpen(false)
      setClaimNotice(item.custody_status === 'pending_turnover' ? 'Claim submitted. Approval and collection must wait for confirmed office custody.' : 'Your claim is pending review. Collection instructions will appear in My claims after approval.')
      setClaimForm({ lostPlace: '', lostDate: '', lostTime: '', identifyingDetails: '', evidence: null })
    } catch (error) {
      console.error('Unable to submit claim:', error)
      setClaimError(error.message || 'Unable to submit your claim.')
    } finally {
      submitLock.current = false
      setClaimSubmitting(false)
    }
  }

  return (
    <>
      <nav aria-label="Breadcrumb" className="flex items-center gap-[9px] text-xs">
        <Link to="/browse" className="text-muted hover:text-ink">Browse items</Link>
        <ChevronRight size={12} className="text-muted" />
        <span className="text-ink">{item.name}</span>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <StatusPill status={item.status} />
            {found && item.custody_status && <CustodyPill status={item.custody_status} />}
            <span className="text-[11px] text-muted">ITEM #{item.id}</span>
          </div>
          <h1 className="text-[28px] font-semibold text-ink sm:text-[32px]">{item.name}</h1>
          <p className="text-[13px] text-muted">
            {reportedDate === 'Date unavailable' ? reportedDate : `Reported on ${reportedDate}`} · {item.category}
          </p>
        </div>
        <div className="flex gap-2.5">
          <Button variant="outline" onClick={toggleSaved} aria-pressed={saved}>
            <Bookmark size={17} className={saved ? 'fill-ink' : ''} />
            {saved ? 'Saved' : 'Save item'}
          </Button>
          <Button variant="outline" onClick={share}>
            {copied ? <Check size={17} /> : <Share2 size={17} />}
            {copied ? 'Link copied' : 'Share'}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-col gap-7 lg:w-[61%] lg:shrink-0">
          <ItemPhoto key={id} item={item} />

          <div className="flex flex-col gap-[13px]">
            <h2 className="text-[19px] font-semibold text-ink">About this item</h2>
            <p className="text-sm leading-[1.8] text-muted">{optionalText(item.description) || 'No description provided.'}</p>
          </div>

          <hr className="border-line" />

          <div className="flex flex-col gap-6 sm:flex-row">
            <Fact icon={MapPin} label={found ? 'Found at' : 'Last seen at'} value={detailPlace} />
            <Fact icon={CalendarDays} label={found ? 'Date found' : 'Date lost'} value={reportedDate} />
            <Fact icon={Clock3} label="Approximate time" value={optionalText(item.time) || 'Time not provided'} />
          </div>

          <a href="#" className="flex items-center gap-[7px] text-[11px] text-muted hover:text-ink">
            <Flag size={13} />
            Something not right? Report this listing
          </a>
        </div>

        <aside className="flex min-w-0 flex-1 flex-col gap-5">
          <Card className="flex flex-col gap-5 p-7">
            <div className="flex flex-col gap-2.5">
              <p className="text-[11px] font-semibold tracking-wide text-brand uppercase">
                {found ? (claimable ? 'Available to claim' : item.custody_status === 'claimed' ? 'Item claimed' : 'Awaiting office custody') : 'Still missing'}
              </p>
              <p className="text-[25px] text-ink">{found ? 'Look familiar?' : 'Seen this item?'}</p>
              <p className="text-[13px] leading-[1.7] text-muted">
                {found
                  ? claimable ? 'You may submit a claim before or after turnover. Approval and collection require confirmed office custody.' : 'This item has been released or is unavailable for new claims.'
                  : 'If you’ve spotted it, let campus staff know so it can find its way back to its owner.'}
              </p>
            </div>

            {found ? (
              <>
                {user ? <Button className="w-full" disabled={!canSubmit || claimSubmitting} onClick={() => setClaimOpen((open) => !open)}>
                  {eligibility.active ? <Check size={17} /> : <ArrowRight size={17} />}
                  {eligibility.label}
                </Button> : <Button as={Link} to="/" state={{ from: `/items/${id}` }} className="w-full" disabled={!claimable}>Sign in to claim</Button>}
                {context?.ownReport && <p className="text-xs text-muted">You cannot claim a found item you reported.</p>}
                {existingClaim?.status === 'rejected' && <p className="text-xs text-muted">Previous claim rejected: {existingClaim.review_note || 'Contact the campus office for clarification.'}</p>}
                {contextError && <p role="alert" className="text-xs text-red-700">{contextError} <button type="button" onClick={resource.refresh} className="underline">Retry claim check</button></p>}
                {claimError && <p role="alert" className="text-xs text-red-700">{claimError}</p>}
                {claimNotice && <p role="status" className="rounded-lg bg-found px-3 py-2 text-xs text-forest">{claimNotice} <Link to="/claims" className="font-semibold underline">View my claims</Link></p>}
                {claimOpen && canSubmit && (
                  <form onSubmit={submit} className="flex flex-col gap-4 border-t border-line pt-5">
                    <p className="text-xs leading-relaxed text-muted">Share details only the owner would know. A description match alone does not guarantee approval.</p>
                    <label className="flex flex-col gap-2 text-xs text-ink">Where did you lose it?<input required maxLength={500} value={claimForm.lostPlace} onChange={updateClaim('lostPlace')} className="min-h-10 rounded-lg border border-line px-3 outline-none focus:border-brand" /></label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-2 text-xs text-ink">Date lost<input required type="date" max={todayLocal()} value={claimForm.lostDate} onChange={updateClaim('lostDate')} className="min-h-10 rounded-lg border border-line px-3 outline-none focus:border-brand" /></label>
                      <label className="flex flex-col gap-2 text-xs text-ink">Approximate time<input required type="time" value={claimForm.lostTime} onChange={updateClaim('lostTime')} className="min-h-10 rounded-lg border border-line px-3 outline-none focus:border-brand" /></label>
                    </div>
                    <label className="flex flex-col gap-2 text-xs text-ink">Private identifying details<textarea required maxLength={5000} rows={4} value={claimForm.identifyingDetails} onChange={updateClaim('identifyingDetails')} placeholder="Include a mark, contents, serial number, or other private detail." className="rounded-lg border border-line px-3 py-2 outline-none focus:border-brand" /></label>
                    <label className="flex flex-col gap-2 text-xs text-ink">Supporting image <input type="file" accept="image/jpeg,image/png" onChange={updateClaim('evidence')} className="text-xs text-muted" /></label>
                    <Button type="submit" disabled={claimSubmitting}>{claimSubmitting ? 'Submitting…' : 'Submit claim for review'}</Button>
                  </form>
                )}
              </>
            ) : (
              <Button as={Link} to="/report" className="w-full">
                <ArrowRight size={17} />
                I found this item
              </Button>
            )}

            <p className="flex items-center gap-[7px] text-[11px] text-muted">
              <LockKeyhole size={13} />
              Your details are only shared with campus staff.
            </p>

            {found && (
              <>
                <hr className="border-line" />
                <div className="flex flex-col gap-4">
                  <h3 className="text-[13px] font-semibold text-ink">Collection information</h3>
                  {collectionPoint ? (
                    <>
                      <Fact icon={Building2} label="Collection point" value={collectionPoint} />
                      <p className="text-xs text-muted">{hours || 'Opening hours not provided.'}</p>
                      <p className="text-xs leading-[1.7] text-muted">
                        Please wait for your claim to be confirmed before visiting. Bring your university ID.
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-muted">Collection point not provided.</p>
                  )}
                </div>
              </>
            )}
          </Card>

          <Card className="flex flex-col gap-4 border-transparent p-6">
            <h3 className="text-sm font-semibold text-brand">A simple, safe return</h3>
            {['Tell us what makes it yours', 'Campus staff verify your claim', 'Collect it with your university ID'].map(
              (step, i) => (
                <div key={step} className="flex items-center gap-2.5">
                  <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full border border-line text-[10px] font-semibold text-brand">
                    {i + 1}
                  </span>
                  <span className="text-xs text-brand">{step}</span>
                </div>
              ),
            )}
          </Card>
        </aside>
      </div>
    </>
  )
}
