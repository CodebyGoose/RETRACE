import { ArrowRight, CheckCircle2, Clock3, XCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Card, Img, PageIntro } from '../components/ui.jsx'
import { fetchMyClaims } from '../data/claimsApi.js'
import { useSession } from '../lib/Session.jsx'
import { useRefreshable } from '../lib/useRefreshable.js'
import { claimOutcome } from '../lib/workflow.js'

const claimStyles = {
  pending_review: 'bg-lost text-lostink',
  approved: 'bg-found text-forest',
  rejected: 'bg-red-50 text-red-700',
}

export default function MyClaims() {
  const { user } = useSession()
  const resource = useRefreshable(fetchMyClaims, `claims:${user?.id}`, { enabled: Boolean(user), privateData: true })
  const { loading, error } = resource
  const claims = resource.data ?? []

  return (
    <>
      <PageIntro title="My claims" description="Track ownership claims and collection instructions in one place."><Button variant="outline" disabled={loading || resource.refreshing} onClick={resource.refresh}>{resource.refreshing ? 'Refreshing...' : 'Refresh claims'}</Button></PageIntro>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loading ? <p className="text-sm text-muted">Loading your claims…</p> : claims.length ? (
        <div className="flex flex-col gap-5">
          {claims.map((claim) => <ClaimCard key={claim.id} claim={claim} />)}
        </div>
      ) : !error && (
        <Card className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <CheckCircle2 size={26} className="text-muted" />
          <h2 className="text-lg font-semibold text-ink">No claims yet</h2>
          <p className="max-w-sm text-sm text-muted">Claims for found items appear here, including those awaiting office turnover.</p>
          <Button as={Link} to="/browse">Browse found items <ArrowRight size={16} /></Button>
        </Card>
      )}
    </>
  )
}

function ClaimCard({ claim }) {
  const item = claim.item
  const released = Boolean(claim.released_at)
  const Icon = claim.status === 'approved' ? CheckCircle2 : claim.status === 'rejected' ? XCircle : Clock3
  return (
    <Card className="flex flex-col gap-5 p-6 sm:flex-row">
      {item && <Img src={item.image} alt="" className="h-28 w-full shrink-0 rounded-lg sm:w-32" />}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Claim #{claim.id.slice(0, 8)}</p>
            <h2 className="mt-1 text-base font-semibold text-ink">{item?.name ?? 'Item unavailable'}</h2>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] ${claimStyles[claim.status]}`}><Icon size={13} />{claimOutcome(claim)}</span>
        </div>
        <p className="text-[11px] text-muted">Custody: {item?.custody_status === 'pending_turnover' ? 'Awaiting turnover' : item?.custody_status === 'in_custody' ? 'In office custody' : item?.custody_status === 'claimed' ? 'Released' : 'Unavailable'}</p>
        <p className="text-xs leading-relaxed text-muted">
          {claim.status === 'pending_review' && (item?.custody_status === 'pending_turnover' ? 'Claim submitted. Approval and collection must wait until the office confirms physical custody.' : item?.custody_status === 'claimed' ? 'This item has been released. Contact staff about this claim.' : 'Campus staff are reviewing your ownership details. You will see their decision here.')}
          {claim.status === 'rejected' && (claim.review_note || 'This claim was not approved. You may contact the campus office for clarification.')}
          {claim.status === 'approved' && (released ? 'This item was recorded as released to you.' : (claim.collection_point || item?.collectionPoint ? `Collection instructions: ${claim.collection_point || item.collectionPoint}. Bring your university ID.` : 'Approved. Contact the campus office for collection instructions before visiting.'))}
        </p>
        {claim.status === 'approved' && !released && <p className="text-xs font-medium text-forest">Bring your university ID for staff to verify against your university record.</p>}
        {item && <Link to={`/items/${item.id}`} className="flex items-center gap-1 text-xs font-semibold text-brand hover:underline">View item <ArrowRight size={14} /></Link>}
      </div>
    </Card>
  )
}
