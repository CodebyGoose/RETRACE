import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Account from '../src/pages/Account.jsx'
const mock=vi.hoisted(()=>({update:vi.fn(),identity:vi.fn(),reports:vi.fn(),user:{id:'student',email:'synthetic@example.invalid',user_metadata:{first_name:'Test',last_name:'Student',student_id:'UNTRUSTED-ID'}}}))
vi.mock('../src/lib/Session.jsx',()=>({useSession:()=>({user:mock.user})}))
vi.mock('../src/lib/sessionApi.js',()=>({fetchTrustedIdentity:(...a)=>mock.identity(...a)}))
vi.mock('../src/data/itemsApi.js',()=>({fetchMyItems:()=>mock.reports()}))
vi.mock('../src/lib/supabase.js',()=>({supabase:{auth:{updateUser:(...a)=>mock.update(...a),signOut:vi.fn()}}}))
beforeEach(()=>{vi.clearAllMocks();mock.identity.mockResolvedValue({student_id:'VERIFIED-ID'});mock.reports.mockResolvedValue([]);mock.update.mockResolvedValue({data:{user:mock.user},error:null})})
it('displays the trusted ID and never writes it through editable metadata',async()=>{
 render(<MemoryRouter><Account/></MemoryRouter>)
 expect(await screen.findByDisplayValue('VERIFIED-ID')).toHaveAttribute('readonly')
 expect(screen.queryByDisplayValue('UNTRUSTED-ID')).not.toBeInTheDocument()
 fireEvent.change(screen.getByLabelText('First name'),{target:{value:'Updated'}})
 await userEvent.click(screen.getByRole('button',{name:'Save changes'}))
 expect(mock.update).toHaveBeenCalledWith({data:{first_name:'Updated',last_name:'Student',department:'BS Computer Engineering'}})
 expect(mock.update.mock.calls[0][0].data).not.toHaveProperty('student_id')
 expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
})
it('does not fall back to an unverified ID when trusted lookup fails',async()=>{
 mock.identity.mockRejectedValue(new Error('offline'))
 render(<MemoryRouter><Account/></MemoryRouter>)
 expect(await screen.findByRole('alert')).toHaveTextContent('verified university identity')
 expect(screen.queryByDisplayValue('UNTRUSTED-ID')).not.toBeInTheDocument()
})
