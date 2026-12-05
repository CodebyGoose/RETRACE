export const WORKFLOW_CHANGED = 'retrace:workflow-changed'
export const AUTH_REFRESH = 'retrace:auth-refresh'

export function notifyWorkflowChanged() {
  window.dispatchEvent(new Event(WORKFLOW_CHANGED))
}

export function claimOutcome(claim) {
  if (claim.released_at) return 'Released'
  if (claim.status === 'approved') return 'Approved'
  if (claim.status === 'rejected') return 'Rejected'
  return claim.item?.custody_status === 'pending_turnover' ? 'Awaiting turnover' : 'Pending review'
}

export function claimEligibility(item, context) {
  if (item.status !== 'found') return { allowed: false, label: 'Lost report' }
  if (item.custody_status === 'claimed' || item.claimed_at) return { allowed: false, label: 'Item already released' }
  if (context?.ownReport) return { allowed: false, label: 'You reported this item' }
  const active = context?.claims?.find(c => ['pending_review', 'approved'].includes(c.status))
  if (active) return { allowed: false, label: `Claim ${active.status.replaceAll('_', ' ')}`, active }
  if (!['pending_turnover', 'in_custody'].includes(item.custody_status)) return { allowed: false, label: 'Claims unavailable' }
  return { allowed: true, label: context?.claims?.some(c => c.status === 'rejected') ? 'Submit another claim' : 'Claim this item' }
}

export function validateDecision(item, decision, note, point) {
  if (decision === 'rejected') {
    if (!note?.trim() || note.trim().length > 2000) throw new Error('Enter a rejection reason of 1-2000 characters.')
  } else if (decision === 'approved') {
    if (item?.custody_status !== 'in_custody' || item.claimed_at) throw new Error('Confirm office custody before approving this claim.')
    if (!point?.trim() || point.trim().length < 3 || point.trim().length > 500) throw new Error('Enter valid collection instructions of 3-500 characters.')
  } else throw new Error('Invalid claim decision.')
}

export function todayLocal() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
