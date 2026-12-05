import { useEffect, useRef, useState } from 'react'
import { fetchClaimEvidence } from '../data/claimsApi.js'

export default function ClaimEvidence({ claimId }) {
  const [url, setUrl] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const control = useRef({ active: true, generation: 0, url: null, pending: false })
  useEffect(() => {
    const scope = control.current
    scope.active = true
    return () => {
      scope.active = false
      ++scope.generation
      if (scope.url) URL.revokeObjectURL(scope.url)
    }
  }, [])
  const close = () => {
    const scope = control.current
    ++scope.generation
    if (scope.url) URL.revokeObjectURL(scope.url)
    scope.url = null
    setUrl('')
  }
  const open = async () => {
    const scope = control.current
    if (scope.pending) return
    close()
    const generation = ++scope.generation
    scope.pending = true
    setPending(true)
    setError('')
    try {
      const blob = await fetchClaimEvidence(claimId)
      if (scope.active && scope.generation === generation) {
        scope.url = URL.createObjectURL(blob)
        setUrl(scope.url)
      }
    } catch (failure) {
      if (scope.active && scope.generation === generation) setError(failure.message || 'Unable to load evidence.')
    } finally {
      scope.pending = false
      if (scope.active) setPending(false)
    }
  }
  return <div className="flex flex-col gap-2">
    <button type="button" disabled={pending} onClick={open} className="text-left text-xs font-semibold text-brand hover:underline disabled:opacity-60">{pending ? 'Loading evidence...' : 'View evidence'}</button>
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    {url && <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <img src={url} alt="Private ownership evidence" className="max-h-72 w-full object-contain" />
      <button type="button" onClick={close} className="text-left text-xs font-semibold text-brand underline">Close evidence</button>
    </div>}
  </div>
}
