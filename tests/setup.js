import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('Live network is disabled in frontend tests.'))))
  window.scrollTo = vi.fn()
  window.confirm = vi.fn(() => true)
  localStorage.clear()
  URL.createObjectURL = vi.fn(() => 'blob:isolated-evidence')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => { cleanup(); vi.useRealTimers() })
