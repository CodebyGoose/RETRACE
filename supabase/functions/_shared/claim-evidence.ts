// Use an authenticated proxy download, never a reusable signed URL. The
// RPC checks current admin/conflict authorization before AND after the privileged
// download. Browser admins have no Storage access to other claimants' images.
export async function downloadClaimEvidence(userClient: any, storageClient: any, claimId: string) {
  const { data: evidencePath, error: accessError } = await userClient.rpc('admin_get_claim_evidence_path', {
    p_claim_id: claimId,
  })
  if (accessError || !evidencePath) return { error: 'Claim evidence unavailable', status: 403 }
  const { data: blob, error: downloadError } = await storageClient.storage.from('claim-evidence').download(evidencePath)
  if (downloadError || !blob) return { error: 'Claim evidence unavailable', status: 403 }
  if (!['image/jpeg', 'image/png'].includes(blob.type) || blob.size > 5 * 1024 * 1024) {
    return { error: 'Unsupported evidence image', status: 415 }
  }
  const { data: finalPath, error: finalError } = await userClient.rpc('admin_get_claim_evidence_path', {
    p_claim_id: claimId,
  })
  if (finalError || finalPath !== evidencePath) return { error: 'Claim evidence unavailable', status: 403 }
  return { blob, status: 200 }
}
