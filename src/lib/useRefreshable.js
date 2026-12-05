import { useCallback, useEffect, useRef, useState } from 'react'
import { WORKFLOW_CHANGED } from './workflow.js'

// One in-flight request per resource. A mutation queues one follow-up read;
// focus/visibility events are coalesced and hidden tabs do not poll.
export function useRefreshable(loader, key, { enabled = true, intervalMs = 30000, privateData = false } = {}) {
  const loadRef = useRef(loader)
  loadRef.current = loader
  const scopeRef = useRef(null)
  const refreshIfIdle = useCallback(() => scopeRef.current?.inFlight ?? scopeRef.current?.run(true) ?? Promise.resolve(null), [])
  const [state, setState] = useState({ key, data: null, loading: enabled, refreshing: false, error: '' })
  const refresh = useCallback(() => scopeRef.current?.run(true) ?? Promise.resolve(null), [])
  useEffect(() => {
    const scope = { key, enabled, active: true, inFlight: null, queued: false, lastStart: 0 }
    scopeRef.current = scope
    setState({ key, data: null, loading: enabled, refreshing: false, error: '' })
    scope.run = (force = false) => {
      if (!scope.active || !enabled) return Promise.resolve(null)
      if (scope.inFlight) {
        if (force) {
          scope.queued = true
          if (privateData) setState(s => ({ ...s, data: null, refreshing: true }))
        }
        return scope.inFlight
      }
      if (!force && Date.now() - scope.lastStart < 1000) return Promise.resolve(null)
      scope.lastStart = Date.now()
      setState(s => ({ ...s, refreshing: true, error: '' }))
      scope.inFlight = (async () => {
        let result = null
        try {
          const data = await loadRef.current()
          if (scope.active && !scope.queued) {
            result = data
            setState({ key, data, loading: false, refreshing: false, error: '' })
          }
        } catch (error) {
          if (scope.active) setState(s => ({ ...s, data: privateData ? null : s.data, loading: false, refreshing: false, error: error.message || 'Unable to refresh right now.' }))
        } finally {
          scope.inFlight = null
          if (scope.active && scope.queued) {
            scope.queued = false
            result = await scope.run(true)
          }
        }
        return result
      })()
      return scope.inFlight
    }
    const visibleRefresh = () => { if (document.visibilityState !== 'hidden') scope.run() }
    const mutationRefresh = () => scope.run(true)
    if (enabled) {
      scope.run(true)
      window.addEventListener('focus', visibleRefresh)
      document.addEventListener('visibilitychange', visibleRefresh)
      window.addEventListener(WORKFLOW_CHANGED, mutationRefresh)
    }
    const timer = enabled && intervalMs ? window.setInterval(visibleRefresh, intervalMs) : null
    return () => {
      scope.active = false
      if (scopeRef.current === scope) scopeRef.current = null
      clearInterval(timer)
      window.removeEventListener('focus', visibleRefresh)
      document.removeEventListener('visibilitychange', visibleRefresh)
      window.removeEventListener(WORKFLOW_CHANGED, mutationRefresh)
    }
  }, [key, enabled, intervalMs, privateData])
  return { ...(state.key === key && !(enabled && !scopeRef.current?.enabled) ? state : { data: null, loading: enabled, refreshing: false, error: '' }), refresh, refreshIfIdle }
}
