import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ItemDetails from '../src/pages/ItemDetails.jsx'
import MyClaims from '../src/pages/MyClaims.jsx'
import Admin from '../src/pages/Admin.jsx'
import ClaimEvidence from '../src/components/ClaimEvidence.jsx'
import { Navbar } from '../src/components/Layout.jsx'
import { WORKFLOW_CHANGED } from '../src/lib/workflow.js'

const mocks = vi.hoisted(() => ({
  session: { user: { id: 'student', app_metadata: { role: 'user' } }, loading: false },
  item: vi.fn(), context: vi.fn(), submit: vi.fn(), claims: vi.fn(), dashboard: vi.fn(),
  turnover: vi.fn(), review: vi.fn(), release: vi.fn(), evidence: vi.fn(), notifications: vi.fn(),
}))
vi.mock('../src/lib/Session.jsx', () => ({ useSession: () => mocks.session }))
vi.mock('../src/data/itemsApi.js', () => ({ fetchItem: (...a) => mocks.item(...a), deleteItem: vi.fn() }))
vi.mock('../src/data/adminApi.js', () => ({ deleteUser: vi.fn() }))
vi.mock('../src/data/claimsApi.js', () => ({
  fetchClaimContext: (...a) => mocks.context(...a), submitClaim: (...a) => mocks.submit(...a),
  fetchMyClaims: (...a) => mocks.claims(...a), fetchAdminData: (...a) => mocks.dashboard(...a),
  confirmTurnover: (...a) => mocks.turnover(...a), reviewClaim: (...a) => mocks.review(...a),
  releaseClaim: (...a) => mocks.release(...a), fetchClaimEvidence: (...a) => mocks.evidence(...a),
}))
vi.mock('../src/data/notificationsApi.js', () => ({ fetchNotifications: (...a) => mocks.notifications(...a) }))
const item = { id: 'LF-1', name: 'Blue bag', status: 'found', custody_status: 'pending_turnover',
  date: '2026-11-29', category: 'Bags', place: 'Library', image: '/photo.png', collection_point: 'Campus Safety' }
const pending = { id: '11111111-1111-1111-1111-111111111111', item_id: item.id, claimant_id: 'other', status: 'pending_review',
  lost_place: 'Library', lost_date: '2026-11-29', lost_time: '10:30', identifying_details: 'Private mark',
  claimant: { firstName: 'Test', lastName: 'Person', identityVerified: true }, item }
function page(Component, route = '/items/LF-1') {
  return render(<MemoryRouter initialEntries={[route]}><Routes>
    <Route path="/items/:id" element={<ItemDetails />} />
    <Route path="/claims" element={<MyClaims />} />
    <Route path="/admin" element={<Admin />} />
    <Route path="/" element={<p>Sign in page</p>} />
  </Routes></MemoryRouter>)
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.session = { user: { id: 'student', app_metadata: { role: 'user' } }, loading: false }
  mocks.item.mockResolvedValue({ ...item })
  mocks.context.mockResolvedValue({ ownReport: false, claims: [] })
  mocks.submit.mockResolvedValue({ ...pending, claimant_id: 'student' })
  mocks.claims.mockResolvedValue([])
  mocks.dashboard.mockResolvedValue({ items: [item], users: [], claims: [pending], conflictedItemIds: [] })
  mocks.turnover.mockResolvedValue({})
  mocks.review.mockResolvedValue({})
  mocks.release.mockResolvedValue({})
  mocks.evidence.mockResolvedValue(new Blob(['image'], { type: 'image/png' }))
  mocks.notifications.mockResolvedValue([])
})
async function fillClaim() {
  fireEvent.change(screen.getByLabelText('Where did you lose it?'), { target: { value: 'Library' } })
  fireEvent.change(screen.getByLabelText('Date lost'), { target: { value: '2026-11-29' } })
  fireEvent.change(screen.getByLabelText('Approximate time'), { target: { value: '10:30' } })
  fireEvent.change(screen.getByLabelText('Private identifying details'), { target: { value: 'My private serial number' } })
}
describe('Item Details', () => {
  it('submits before turnover and prevents a repeated in-flight submission', async () => {
    let resolve
    mocks.submit.mockReturnValue(new Promise(r => { resolve = r }))
    page(ItemDetails)
    await userEvent.click(await screen.findByRole('button', { name: 'Claim this item' }))
    expect(screen.getByText(/approval and collection require confirmed office custody/i)).toBeInTheDocument()
    await fillClaim()
    const button = screen.getByRole('button', { name: 'Submit claim for review' })
    fireEvent.click(button); fireEvent.click(button)
    expect(mocks.submit).toHaveBeenCalledTimes(1)
    expect(mocks.submit.mock.calls[0][0]).toMatchObject({ itemId: 'LF-1', lostPlace: 'Library' })
    await act(async () => resolve(pending))
    expect(await screen.findByText(/Claim submitted. Approval and collection must wait/)).toBeInTheDocument()
  })
  it('permits an eligible rejected claimant to resubmit', async () => {
    mocks.context.mockResolvedValue({ ownReport: false, claims: [{ ...pending, status: 'rejected', review_note: 'Details differ' }] })
    page(ItemDetails)
    await userEvent.click(await screen.findByRole('button', { name: 'Submit another claim' }))
    expect(screen.getByText(/Details differ/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit claim for review' })).toBeEnabled()
  })
  it.each(['pending_review', 'approved'])('blocks duplicate %s claims', async status => {
    mocks.context.mockResolvedValue({ ownReport: false, claims: [{ ...pending, status }] })
    page(ItemDetails)
    expect(await screen.findByRole('button', { name: `Claim ${status.replaceAll('_', ' ')}` })).toBeDisabled()
  })
  it('blocks claiming a self-reported item', async () => {
    mocks.context.mockResolvedValue({ ownReport: true, claims: [] })
    page(ItemDetails)
    expect(await screen.findByRole('button', { name: 'You reported this item' })).toBeDisabled()
  })
  it('blocks new claims after release', async () => {
    mocks.item.mockResolvedValue({ ...item, custody_status: 'claimed' })
    page(ItemDetails)
    expect(await screen.findByRole('button', { name: 'Item already released' })).toBeDisabled()
  })
  it('offers sign-in for public visitors without requesting private claim data', async () => {
    mocks.session.user = null
    page(ItemDetails)
    expect(await screen.findByRole('link', { name: 'Sign in to claim' })).toHaveAttribute('href', '/')
    expect(mocks.context).not.toHaveBeenCalled()
  })
  it('fails closed when private eligibility cannot be checked and supports retry', async () => {
    mocks.context.mockRejectedValueOnce(new Error('offline'))
    page(ItemDetails)
    expect(await screen.findByRole('button', { name: 'Claim this item' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Retry claim check' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Claim this item' })).toBeEnabled())
  })
  it('shows submission errors without claiming success', async () => {
    mocks.submit.mockRejectedValue(new Error('Item released while submitting'))
    page(ItemDetails)
    await userEvent.click(await screen.findByRole('button', { name: 'Claim this item' }))
    await fillClaim()
    await userEvent.click(screen.getByRole('button', { name: 'Submit claim for review' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Item released while submitting')
  })
  it('preserves invalid-date fallback, image fallback and saved items', async () => {
    mocks.item.mockResolvedValue({ ...item, date: '2026-02-31', heroImage: '/broken.png' })
    page(ItemDetails)
    await screen.findByRole('heading', { name: 'Blue bag' })
    expect(screen.getAllByText('Date unavailable').length).toBeGreaterThan(0)
    fireEvent.error(screen.getByAltText('Blue bag'))
    expect(screen.getByAltText('Blue bag')).toHaveAttribute('src', '/photo.png')
    await userEvent.click(screen.getByRole('button', { name: 'Save item' }))
    expect(JSON.parse(localStorage.getItem('retrace:saved-items'))[0].id).toBe('LF-1')
  })
})
describe('My Claims', () => {
  it('distinguishes turnover, review, approval, rejection and release', async () => {
    mocks.claims.mockResolvedValue([
      { ...pending, id: 'a', item: { ...item } },
      { ...pending, id: 'b', item: { ...item, custody_status: 'in_custody' } },
      { ...pending, id: 'c', status: 'approved', collection_point: 'Safety office 9-5', item: { ...item, custody_status: 'in_custody' } },
      { ...pending, id: 'd', status: 'rejected', review_note: 'Item released to another verified claimant.' },
      { ...pending, id: 'e', status: 'approved', released_at: '2026-11-30T01:00:00Z', item: { ...item, custody_status: 'claimed' } },
    ])
    page(MyClaims, '/claims')
    expect(await screen.findByText('Awaiting turnover')).toBeInTheDocument()
    expect(screen.getByText('Pending review')).toBeInTheDocument()
    expect(screen.getByText('Approved')).toBeInTheDocument()
    expect(screen.getByText('Rejected')).toBeInTheDocument()
    expect(screen.getByText('Released')).toBeInTheDocument()
    expect(screen.getByText(/Safety office 9-5/)).toBeInTheDocument()
    expect(screen.getByText('Item released to another verified claimant.')).toBeInTheDocument()
  })
  it('refreshes on a workflow change and clears private rows on error', async () => {
    mocks.claims.mockResolvedValueOnce([pending]).mockRejectedValue(new Error('Session no longer authorized'))
    page(MyClaims, '/claims')
    await screen.findByRole('heading', { name: 'Blue bag' })
    act(() => window.dispatchEvent(new Event(WORKFLOW_CHANGED)))
    expect(await screen.findByRole('alert')).toHaveTextContent('Session no longer authorized')
    expect(screen.queryByRole('heading', { name: 'Blue bag' })).not.toBeInTheDocument()
  })
})
describe('Administrator workflow', () => {
  beforeEach(() => { mocks.session.user = { id: 'admin', app_metadata: { role: 'admin' } } })
  it('confirms turnover through the correctly scoped handler and refreshes queues', async () => {
    page(Admin, '/admin')
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm received' }))
    expect(mocks.turnover).toHaveBeenCalledWith('LF-1')
    expect(await screen.findByText('Office custody confirmed.')).toBeInTheDocument()
    expect(mocks.dashboard.mock.calls.length).toBeGreaterThan(1)
  })
  it('rejects before turnover only after a reason is entered', async () => {
    page(Admin, '/admin')
    const group = await screen.findByRole('group', { name: 'Review claim for Blue bag' })
    expect(within(group).getByRole('button', { name: 'Approve claim' })).toBeDisabled()
    await userEvent.click(within(group).getByRole('button', { name: 'Reject' }))
    expect(mocks.review).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('rejection reason')
    await userEvent.type(within(group).getByLabelText('Decision note or rejection reason'), 'Identifying details differ')
    await userEvent.click(within(group).getByRole('button', { name: 'Reject' }))
    expect(mocks.review).toHaveBeenCalledWith(pending.id, 'rejected', 'Identifying details differ', 'Campus Safety')
  })
  it('submits the displayed collection fallback and blocks repeated approval', async () => {
    let resolve
    mocks.review.mockReturnValue(new Promise(r => { resolve = r }))
    mocks.dashboard.mockResolvedValue({ items: [{ ...item, custody_status: 'in_custody' }], claims: [pending], users: [] })
    page(Admin, '/admin')
    const button = await screen.findByRole('button', { name: 'Approve claim' })
    fireEvent.click(button); fireEvent.click(button)
    expect(mocks.review).toHaveBeenCalledTimes(1)
    expect(mocks.review).toHaveBeenCalledWith(pending.id, 'approved', '', 'Campus Safety')
    await act(async () => resolve({}))
    expect(await screen.findByText(/Claim approved. Collection instructions/)).toBeInTheDocument()
  })
  it('requires valid collection instructions and displays RPC errors', async () => {
    mocks.dashboard.mockResolvedValue({ items: [{ ...item, custody_status: 'in_custody', collection_point: '' }], claims: [pending], users: [] })
    mocks.review.mockRejectedValue(new Error('Another claim is already approved'))
    page(Admin, '/admin')
    const button = await screen.findByRole('button', { name: 'Approve claim' })
    await userEvent.click(button)
    expect(mocks.review).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('Collection instructions'), 'Safety office, weekdays')
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('Another claim is already approved')
  })
  it('does not render own or competing claim details or evidence', async () => {
    mocks.dashboard.mockResolvedValue({ items: [item], users: [], conflictedItemIds: ['LF-1'], claims: [
      { ...pending, claimant_id: 'admin', identifying_details: 'Own private details' },
      { ...pending, id: 'competing', identifying_details: 'Competing private details', evidenceAvailable: true },
    ] })
    page(Admin, '/admin')
    await screen.findByText('No claims are waiting for review.')
    expect(screen.queryByText('Competing private details')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'View evidence' })).not.toBeInTheDocument()
    expect(mocks.evidence).not.toHaveBeenCalled()
  })
  it('requires trusted identity, entered ID and an in-person check before release', async () => {
    mocks.dashboard.mockResolvedValue({ items: [{ ...item, custody_status: 'in_custody' }], users: [], claims: [{ ...pending, status: 'approved', collection_point: 'Safety' }] })
    page(Admin, '/admin')
    const button = await screen.findByRole('button', { name: 'Record release' })
    expect(button).toBeDisabled()
    await userEvent.type(screen.getByLabelText('University ID verified in person'), 'SYNTHETIC-ID')
    expect(button).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'I checked the university ID in person.' }))
    await userEvent.click(button)
    expect(mocks.release).toHaveBeenCalledWith(pending.id, 'SYNTHETIC-ID')
    expect(await screen.findByText(/Physical release recorded/)).toBeInTheDocument()
  })
  it('keeps release errors visible, refreshes the queue, and prevents repeated submissions', async () => {
    let reject
    mocks.release.mockReturnValue(new Promise((resolve, fail) => { reject = fail }))
    mocks.dashboard.mockResolvedValue({ items: [{ ...item, custody_status: 'in_custody' }], users: [], claims: [{ ...pending, status: 'approved' }] })
    page(Admin, '/admin')
    const button = await screen.findByRole('button', { name: 'Record release' })
    await userEvent.type(screen.getByLabelText('University ID verified in person'), 'WRONG-SYNTHETIC-ID')
    await userEvent.click(screen.getByRole('checkbox', { name: 'I checked the university ID in person.' }))
    fireEvent.click(button); fireEvent.click(button)
    expect(mocks.release).toHaveBeenCalledTimes(1)
    await act(async () => reject(new Error('University ID does not match the trusted record')))
    expect(await screen.findByRole('alert')).toHaveTextContent('does not match the trusted record')
    expect(screen.queryByText(/Physical release recorded/)).not.toBeInTheDocument()
    expect(mocks.dashboard).toHaveBeenCalledTimes(2)
    expect(button).toBeEnabled()
  })
  it('does not release a claimant without trusted identity', async () => {
    mocks.dashboard.mockResolvedValue({ items: [{ ...item, custody_status: 'in_custody' }], users: [], claims: [{ ...pending, status: 'approved', claimant: { identityVerified: false } }] })
    page(Admin, '/admin')
    expect(await screen.findByRole('button', { name: 'Record release' })).toBeDisabled()
    expect(screen.getByText(/Trusted university identity verification is required/)).toBeInTheDocument()
  })
})
describe('Authenticated evidence', () => {
  it('uses blob previews and revokes them on close/unmount', async () => {
    const view=render(<ClaimEvidence claimId="claim" />)
    await userEvent.click(screen.getByRole('button', { name: 'View evidence' }))
    expect(await screen.findByAltText('Private ownership evidence')).toHaveAttribute('src', 'blob:isolated-evidence')
    expect(mocks.evidence).toHaveBeenCalledWith('claim')
    await userEvent.click(screen.getByRole('button', { name: 'Close evidence' }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:isolated-evidence')
    await userEvent.click(screen.getByRole('button', { name: 'View evidence' }))
    await screen.findByAltText('Private ownership evidence')
    view.unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2)
  })
  it('shows authorization failures without exposing a URL', async () => {
    mocks.evidence.mockRejectedValue(new Error('Claim evidence unavailable'))
    render(<ClaimEvidence claimId="claim" />)
    await userEvent.click(screen.getByRole('button', { name: 'View evidence' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Claim evidence unavailable')
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })
})
describe('Notifications', () => {
  it('shows personal and operational updates for administrators', async () => {
    mocks.session.user={id:'admin',app_metadata:{role:'admin'}}
    mocks.notifications.mockResolvedValue([
      { id:'personal',title:'Claim approved',body:'Collect your item',href:'/claims' },
      { id:'staff',title:'Ownership claim needs review',body:'Staff attention required',href:'/admin' },
    ])
    render(<MemoryRouter><Navbar /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button',{name:'Notifications'}))
    expect(await screen.findByRole('link',{name:/Claim approved/})).toHaveAttribute('href','/claims')
    expect(screen.getByRole('link',{name:/Ownership claim needs review/})).toHaveAttribute('href','/admin')
    expect(screen.getByRole('link',{name:'My claims'})).toBeInTheDocument()
    expect(screen.getByRole('link',{name:'Browse items'})).toBeInTheDocument()
  })
  it('does not request notifications for anonymous visitors', async () => {
    mocks.session.user=null
    render(<MemoryRouter><Navbar /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button',{name:'Notifications'}))
    expect(screen.getByText('Sign in to see your updates.')).toBeInTheDocument()
    expect(mocks.notifications).not.toHaveBeenCalled()
  })
})
