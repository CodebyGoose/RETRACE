import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { supabase } from './supabase.js'
import { isAdmin } from './auth.js'
import { AUTH_REFRESH } from './workflow.js'

const SessionContext = createContext(null)

export function SessionProvider({ children }) {
  const [state, setState] = useState({ user: null, loading: true, error: '' })
  const control = useRef({ active: false, generation: 0, lastCheck: 0 })
  const refreshUser = useCallback(async () => {
    const scope = control.current
    const generation = ++scope.generation
    scope.lastCheck = Date.now()
    if (!supabase) {
      if (scope.active) setState({ user: null, loading: false, error: '' })
      return null
    }
    try {
      const { data, error } = await supabase.auth.getUser()
      if (error) throw error
      if (scope.active && generation === scope.generation) setState({ user: data.user, loading: false, error: '' })
      return data.user
    } catch {
      if (scope.active && generation === scope.generation) setState({ user: null, loading: false, error: 'Please sign in to continue.' })
      return null
    }
  }, [])

  useEffect(() => {
    const scope = control.current
    scope.active = true
    refreshUser()
    let timer
    const subscription = supabase?.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return
      ++scope.generation
      if (event === 'SIGNED_OUT') setState({ user: null, loading: false, error: '' })
      else {
        // Return synchronously from the Auth callback before using Auth again.
        clearTimeout(timer)
        if (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') setState(s => s.user?.id === session?.user?.id ? s : { user: null, loading: true, error: '' })
        timer = setTimeout(refreshUser, 0)
      }
    }).data.subscription
    const onFocus = () => {
      if (document.visibilityState !== 'hidden' && Date.now() - scope.lastCheck > 30000) refreshUser()
    }
    window.addEventListener('focus', onFocus)
    window.addEventListener(AUTH_REFRESH, refreshUser)
    return () => {
      scope.active = false
      ++scope.generation
      clearTimeout(timer)
      subscription?.unsubscribe()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(AUTH_REFRESH, refreshUser)
    }
  }, [refreshUser])
  return <SessionContext.Provider value={{ ...state, refreshUser }}>{children}</SessionContext.Provider>
}

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('SessionProvider is required.')
  return session
}

export function RequireSession({ admin = false }) {
  const { user, loading } = useSession()
  const location = useLocation()
  if (loading) return <p role="status" className="text-sm text-muted">Checking your session...</p>
  if (!user) return <Navigate to="/" replace state={{ from: location.pathname }} />
  if (admin && !isAdmin(user)) return <Navigate to="/home" replace />
  return <Outlet />
}
