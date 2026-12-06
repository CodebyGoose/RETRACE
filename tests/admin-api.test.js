import { beforeEach, expect, it, vi } from 'vitest'
import { deleteUser, fetchAdminUsers } from '../src/data/adminApi.js'
const mock = vi.hoisted(() => ({ require: vi.fn(), invoke: vi.fn() }))
vi.mock('../src/lib/sessionApi.js', () => ({ requireUser: (...args) => mock.require(...args) }))
vi.mock('../src/lib/supabase.js', () => ({ supabase: { functions: { invoke: (...args) => mock.invoke(...args) } } }))
beforeEach(() => { vi.clearAllMocks(); mock.require.mockResolvedValue({ id: 'admin' }); mock.invoke.mockResolvedValue({ data: { users: [] }, error: null }) })
it('requires current administrator access before any account endpoint call', async () => {
  mock.require.mockRejectedValue(new Error('Session expired'))
  await expect(deleteUser('synthetic-user')).rejects.toThrow('Session expired')
  await expect(fetchAdminUsers()).rejects.toThrow('Session expired')
  expect(mock.require).toHaveBeenCalledWith(true)
  expect(mock.invoke).not.toHaveBeenCalled()
})
it('uses only the explicit delete-user contract after authorization', async () => {
  await deleteUser('synthetic-user')
  expect(mock.invoke).toHaveBeenCalledWith('delete-user', { body: { userId: 'synthetic-user' } })
})
it('presents safe account service errors returned by the function', async () => {
  mock.invoke.mockResolvedValue({ error: { message: 'Function error', context: { clone: () => ({ json: async () => ({ error: 'Account has retained claim history' }) }) } } })
  await expect(deleteUser('synthetic-user')).rejects.toThrow('Account has retained claim history')
})
