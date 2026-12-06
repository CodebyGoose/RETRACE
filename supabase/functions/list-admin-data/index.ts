import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let stage = 'initializing'
  try {
    const authorization = request.headers.get('Authorization')
    if (!authorization) return json({ error: 'Missing authorization' }, 401)

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    // Service role is used only for the Auth directory, never claims/evidence.
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    stage = 'checking admin access'
    const { data: callerData, error: callerError } = await userClient.auth.getUser()
    if (callerError || callerData.user?.app_metadata?.role !== 'admin') {
      return json({ error: 'Admin access required' }, 403)
    }

    stage = 'loading reports'
    const { data: items, error: itemsError } = await userClient.rpc('admin_get_items')
    if (itemsError) return json({ error: itemsError.message, stage }, 500)

    stage = 'loading claims'
    // RLS filters competing claims for every item the caller has ever claimed.
    // Own claims remain accessible through My Claims, not the review queue.
    const claims: any[] = []
    for (let offset = 0; ; offset += 500) {
      const { data: page, error: claimsError } = await userClient.from('claims').select('*')
        .neq('claimant_id', callerData.user.id).order('id').range(offset, offset + 499)
      if (claimsError) return json({ error: 'Unable to load claims', stage }, 500)
      claims.push(...(page ?? []))
      if (!page || page.length < 500) break
    }

    stage = 'loading users'
    const directoryUsers: any[] = []
    for (let page = 1; ; page++) {
      const { data: userPage, error: usersError } = await adminClient.auth.admin.listUsers({ page, perPage: 500 })
      if (usersError) return json({ error: 'Unable to load users', stage }, 500)
      directoryUsers.push(...(userPage?.users ?? []))
      if (!userPage || userPage.users.length < 500) break
    }
    // Student IDs come exclusively from the trusted administrator-managed table.
    const identityMap = new Map<string, string>()
    for (let offset = 0; ; offset += 500) {
      const { data: page, error } = await userClient.from('university_identities').select('user_id, student_id')
        .order('user_id').range(offset, offset + 499)
      if (error) return json({ error: 'Unable to load trusted identities', stage }, 500)
      for (const identity of page ?? []) identityMap.set(identity.user_id, identity.student_id)
      if (!page || page.length < 500) break
    }

    const userMap = new Map(directoryUsers.map((user) => [
      user.id,
      {
        id: user.id,
        email: user.email,
        createdAt: user.created_at,
        firstName: user.user_metadata?.first_name ?? '',
        lastName: user.user_metadata?.last_name ?? '',
        studentId: identityMap.get(user.id) ?? '',
        identityVerified: identityMap.has(user.id),
        department: user.user_metadata?.department ?? '',
        role: user.app_metadata?.role ?? 'user',
      },
    ]))

    const claimsWithDetails = claims.map((claim) => ({
      ...claim, claimant: userMap.get(claim.claimant_id) ?? null,
      evidenceUrl: null, evidenceAvailable: Boolean(claim.evidence_path), evidenceClaimId: claim.id,
    }))

    // Recheck after directory work. RLS is authoritative for the actual claims
    // query; evidence access is separately rechecked at download time.
    const { error: finalAccessError } = await userClient.rpc('admin_get_items')
    if (finalAccessError) return json({ error: 'Admin access required' }, 403)
    return json({
      items: (items ?? []).map((item) => ({ ...item, reporter: userMap.get(item.reported_by) ?? null })),
      claims: claimsWithDetails,
      users: [...userMap.values()],
    })
  } catch (error) {
    console.error(`Admin dashboard failed during ${stage}:`, error)
    return json({
      error: error instanceof Error ? error.message : 'Unexpected admin dashboard error',
      stage,
    }, 500)
  }
})
