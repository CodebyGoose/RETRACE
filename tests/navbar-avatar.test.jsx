import { beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Navbar } from '../src/components/Layout.jsx'
import Account from '../src/pages/Account.jsx'
import { SessionProvider } from '../src/lib/Session.jsx'

const mock = vi.hoisted(() => ({
  user: null, changed: null, getUser: vi.fn(), updateUser: vi.fn(),
  notifications: vi.fn(), identity: vi.fn(), reports: vi.fn(), unsubscribe: vi.fn(),
}))
vi.mock('../src/lib/supabase.js', () => ({ supabase: { auth: {
  getUser: () => mock.getUser(),
  updateUser: (...args) => mock.updateUser(...args),
  onAuthStateChange: callback => {
    mock.changed = callback
    return { data: { subscription: { unsubscribe: mock.unsubscribe } } }
  },
} } }))
vi.mock('../src/data/notificationsApi.js', () => ({ fetchNotifications: () => mock.notifications() }))
vi.mock('../src/lib/sessionApi.js', () => ({ fetchTrustedIdentity: (...args) => mock.identity(...args) }))
vi.mock('../src/data/itemsApi.js', () => ({ fetchMyItems: () => mock.reports() }))

beforeEach(() => {
  vi.clearAllMocks()
  mock.user = null
  mock.changed = null
  mock.getUser.mockImplementation(async () => ({ data: { user: mock.user }, error: null }))
  mock.notifications.mockResolvedValue([])
  mock.identity.mockResolvedValue(null)
  mock.reports.mockResolvedValue([])
  mock.updateUser.mockImplementation(async ({ data }) => {
    mock.user = { ...mock.user, user_metadata: { ...mock.user.user_metadata, ...data } }
    // The real SDK emits this event after a successful profile update.
    mock.changed('USER_UPDATED', { user: mock.user })
    return { data: { user: mock.user }, error: null }
  })
})
function renderNavbar(account = false) {
  return render(<MemoryRouter initialEntries={['/account']}><SessionProvider>
    <Navbar />{account && <Account />}
  </SessionProvider></MemoryRouter>)
}
const avatar = () => screen.getByRole('link', { name: 'Your account' })

it.each([
  ['first and last names', { first_name: 'Test', last_name: 'Student' }, 'other@example.invalid', 'TS'],
  ['trimmed names', { first_name: '  alice ', last_name: ' brown  ' }, 'other@example.invalid', 'AB'],
  ['legacy name fields', { first: 'First', last: 'Last' }, 'other@example.invalid', 'FL'],
  ['one available name', { last_name: 'Doe' }, 'other@example.invalid', 'D'],
  ['missing names', {}, 'student@example.invalid', 'S'],
  ['blank names', { first_name: ' ', last_name: '' }, '  email@example.invalid', 'E'],
  ['missing name and email', {}, undefined, 'U'],
])('shows %s without another profile request', async (_, metadata, email, initials) => {
  mock.user = { id: 'student', email, user_metadata: metadata }
  renderNavbar()
  await waitFor(() => expect(avatar()).toHaveTextContent(new RegExp(`^${initials}$`)))
  expect(mock.getUser).toHaveBeenCalledTimes(1)
  expect(mock.identity).not.toHaveBeenCalled()
  expect(mock.reports).not.toHaveBeenCalled()
})

it('updates on login, account switching and logout without retaining old initials', async () => {
  renderNavbar()
  await waitFor(() => expect(mock.getUser).toHaveBeenCalledTimes(1))
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveTextContent(/^U$/)
  mock.user = { id: 'first', email: 'first@example.invalid', user_metadata: { first_name: 'Alice', last_name: 'Brown' } }
  act(() => mock.changed('SIGNED_IN', { user: mock.user }))
  await waitFor(() => expect(avatar()).toHaveTextContent(/^AB$/))
  mock.user = { id: 'second', email: 'second@example.invalid', user_metadata: { first_name: 'Chris', last_name: 'Diaz' } }
  act(() => mock.changed('SIGNED_IN', { user: mock.user }))
  await waitFor(() => expect(avatar()).toHaveTextContent(/^CD$/))
  mock.user = null
  act(() => mock.changed('SIGNED_OUT', null))
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveTextContent(/^U$/)
  expect(mock.getUser).toHaveBeenCalledTimes(3)
})

it('shares Account initials and updates the navbar after a successful profile save', async () => {
  mock.user = { id: 'student', email: 'student@example.invalid', user_metadata: { first_name: 'Test', last_name: 'Student' } }
  renderNavbar(true)
  await screen.findByDisplayValue('Test')
  expect(avatar()).toHaveTextContent(/^TS$/)
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Updated' } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Member' } })
  expect(avatar()).toHaveTextContent(/^TS$/) // The navbar uses saved profile data.
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await screen.findByText('Changes saved.')
  await waitFor(() => expect(avatar()).toHaveTextContent(/^UM$/))
  expect(screen.getAllByText('UM')).toHaveLength(2)
  expect(mock.getUser).toHaveBeenCalledTimes(2) // Initial validation + existing USER_UPDATED validation.
  expect(mock.identity).toHaveBeenCalledTimes(1)
  expect(mock.reports).toHaveBeenCalledTimes(1)
})

it('preserves avatar styling, its account link and the notification dropdown', async () => {
  mock.user = { id: 'student', user_metadata: { first_name: 'Test', last_name: 'Student' } }
  renderNavbar()
  await waitFor(() => expect(avatar()).toHaveTextContent(/^TS$/))
  expect(avatar()).toHaveAttribute('href', '/account')
  expect(avatar()).toHaveClass('size-[38px]', 'rounded-full', 'bg-brand/70', 'text-xs', 'text-white')
  const bell = screen.getByRole('button', { name: 'Notifications' })
  await userEvent.click(bell)
  expect(bell).toHaveAttribute('aria-expanded', 'true')
  expect(await screen.findByText(/all caught up/)).toBeInTheDocument()
  await userEvent.click(bell)
  expect(bell).toHaveAttribute('aria-expanded', 'false')
  expect(mock.getUser).toHaveBeenCalledTimes(1)
})
