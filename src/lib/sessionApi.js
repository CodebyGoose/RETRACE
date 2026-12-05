import { supabase } from './supabase.js'
import { isAdmin } from './auth.js'
import { AUTH_REFRESH } from './workflow.js'

export async function requireUser(admin = false) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    window.dispatchEvent(new Event(AUTH_REFRESH))
    const failure = new Error('Your session has expired. Please sign in again.')
    failure.code = 'AUTH_REQUIRED'
    throw failure
  }
  if (admin && !isAdmin(data.user)) {
    window.dispatchEvent(new Event(AUTH_REFRESH))
    throw new Error('Administrator access is required.')
  }
  return data.user
}

export async function fetchTrustedIdentity(userId) {
  const { data, error } = await supabase.from('university_identities')
    .select('student_id, verified_at').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return data
}
