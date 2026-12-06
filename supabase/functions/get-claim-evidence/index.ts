import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { downloadClaimEvidence } from '../_shared/claim-evidence.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const headers = { ...corsHeaders, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (error: string, status: number) => new Response(JSON.stringify({ error }), {
  status, headers: { ...headers, 'Content-Type': 'application/json' },
})

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json('Method not allowed', 405)
  try {
    const authorization = request.headers.get('Authorization')
    if (!authorization) return json('Missing authorization', 401)
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await userClient.auth.getUser()
    if (error || data.user?.app_metadata?.role !== 'admin') return json('Admin access required', 403)
    const body = await request.json()
    if (typeof body.claimId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.claimId)) {
      return json('A valid claim ID is required', 400)
    }
    const storageClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const result = await downloadClaimEvidence(userClient, storageClient, body.claimId)
    if (result.error || !result.blob) return json(result.error || 'Claim evidence unavailable', result.status)
    return new Response(result.blob, {
      headers: { ...headers, 'Content-Type': result.blob.type, 'Content-Disposition': 'inline; filename="claim-evidence"' },
    })
  } catch {
    return json('Unable to retrieve claim evidence', 500)
  }
})
