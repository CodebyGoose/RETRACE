import { supabase, supabaseUrl, supabasePublishableKey } from '../lib/supabase.js'
import { requireUser } from '../lib/sessionApi.js'
import { notifyWorkflowChanged, todayLocal } from '../lib/workflow.js'
import { mapItem } from './itemsApi.js'

async function rows(query) {
  const result = []
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await query().range(offset, offset + 499)
    if (error) throw error
    result.push(...(data ?? []))
    if (!data || data.length < 500) return result
  }
}

export async function submitClaim({ itemId, lostPlace, lostDate, lostTime, identifyingDetails, evidence }) {
  const user = await requireUser()
  if (!lostPlace?.trim() || lostPlace.trim().length > 500 || !identifyingDetails?.trim() || identifyingDetails.trim().length > 5000 || !/^\d{4}-\d{2}-\d{2}$/.test(lostDate) || lostDate > todayLocal() || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(lostTime)) {
    throw new Error('Enter valid loss details, including the date, time, and private identifying details.')
  }
  let evidencePath = null
  if (evidence) {
    if (!['image/jpeg', 'image/png'].includes(evidence.type) || evidence.size > 5 * 1024 * 1024) throw new Error('Supporting evidence must be a JPG or PNG no larger than 5 MB.')
    const extension = evidence.type === 'image/png' ? 'png' : 'jpg'
    evidencePath = `${user.id}/${crypto.randomUUID()}.${extension}`
    const { error } = await supabase.storage.from('claim-evidence').upload(evidencePath, evidence, { contentType: evidence.type, upsert: false })
    if (error) throw error
  }
  const { data, error } = await supabase.rpc('submit_claim', {
    p_item_id: itemId, p_lost_place: lostPlace.trim(), p_lost_date: lostDate,
    p_lost_time: lostTime, p_identifying_details: identifyingDetails.trim(), p_evidence_path: evidencePath,
  })
  // Evidence retention deliberately forbids browser cleanup. Never delete a
  // possibly attached image after an uncertain network/transaction outcome.
  if (error) throw error
  notifyWorkflowChanged()
  return data
}

export async function fetchClaimContext(itemId, userId) {
  const [claims, reports] = await Promise.all([
    rows(() => supabase.from('claims').select('id,item_id,status,released_at,review_note,created_at')
      .eq('claimant_id', userId).eq('item_id', itemId).order('created_at', { ascending: false })),
    rows(() => supabase.rpc('get_my_items')),
  ])
  return { claims, ownReport: reports.some(item => item.id === itemId) }
}

export async function fetchMyClaims() {
  const user = await requireUser()
  const claims = await rows(() => supabase.from('claims').select('*').eq('claimant_id', user.id).order('created_at', { ascending: false }).order('id'))
  const ids = [...new Set(claims.map(c => c.item_id))]
  const items = []
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await supabase.from('public_item_details').select('*').in('id', ids.slice(offset, offset + 100))
    if (error) throw error
    items.push(...data)
  }
  const map = new Map(items.map(i => [i.id, mapItem(i)]))
  return claims.map(c => ({ ...c, item: map.get(c.item_id) ?? null }))
}

async function functionError(error) {
  try {
    const body = await error.context.clone().json()
    return new Error(body.error || error.message)
  } catch { return new Error(error.message || 'Unable to complete this request.') }
}

export async function fetchAdminData() {
  const user = await requireUser(true)
  const [result, ownClaims] = await Promise.all([
    supabase.functions.invoke('list-admin-data', { body: {} }),
    rows(() => supabase.from('claims').select('item_id').eq('claimant_id', user.id).order('id')),
  ])
  if (result.error) throw await functionError(result.error)
  const conflicts = new Set(ownClaims.map(c => c.item_id))
  return { ...result.data, conflictedItemIds: [...conflicts], claims: (result.data.claims ?? []).filter(c => c.claimant_id !== user.id && !conflicts.has(c.item_id)) }
}

export async function fetchClaimEvidence(claimId) {
  await requireUser(true)
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Please sign in again to view evidence.')
  // The installed Functions client decodes image/* responses as text. Fetch
  // bytes directly with the same session JWT and public project key instead.
  const response = await fetch(`${supabaseUrl}/functions/v1/get-claim-evidence`, {
    method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: supabasePublishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ claimId }), cache: 'no-store',
  })
  if (!response.ok) {
    let message = 'Claim evidence is unavailable or you are not authorized to view it.'
    try { message = (await response.json()).error || message } catch { /* keep safe fallback */ }
    throw new Error(message)
  }
  const blob = await response.blob()
  if (!['image/jpeg', 'image/png'].includes(blob.type) || blob.size > 5 * 1024 * 1024) throw new Error('The evidence image is unsupported or too large.')
  return blob
}

async function mutate(name, args) {
  await requireUser(true)
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  notifyWorkflowChanged()
  return data
}
export const confirmTurnover = itemId => mutate('admin_confirm_turnover', { p_item_id: itemId })
export const reviewClaim = (claimId, decision, note, point) => mutate('admin_review_claim', {
  p_claim_id: claimId, p_decision: decision, p_review_note: note?.trim() || null, p_collection_point: point?.trim() || null,
})
export const releaseClaim = (claimId, studentId) => {
  if (!studentId?.trim()) return Promise.reject(new Error('Enter the university ID verified in person.'))
  return mutate('admin_release_claim', { p_claim_id: claimId, p_verified_student_id: studentId.trim() })
}
