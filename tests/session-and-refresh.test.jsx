import { beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SessionProvider, RequireSession, useSession } from '../src/lib/Session.jsx'
import { useRefreshable } from '../src/lib/useRefreshable.js'
import { WORKFLOW_CHANGED } from '../src/lib/workflow.js'
const mock=vi.hoisted(()=>({getUser:vi.fn(),changed:null,unsubscribe:vi.fn()}))
vi.mock('../src/lib/supabase.js',()=>({supabase:{auth:{getUser:()=>mock.getUser(),onAuthStateChange:callback=>{mock.changed=callback;return {data:{subscription:{unsubscribe:mock.unsubscribe}}}}}}}))
beforeEach(()=>{vi.clearAllMocks();mock.getUser.mockResolvedValue({data:{user:null},error:null})})
function guarded(route,admin=false){return render(<MemoryRouter initialEntries={[route]}><SessionProvider><Routes>
 <Route path="/" element={<p>Sign in</p>}/><Route path="/browse" element={<p>Public browse</p>}/><Route path="/home" element={<p>Home</p>}/>
 <Route element={<RequireSession admin={admin}/>}><Route path="/protected" element={<p>Private content</p>}/></Route>
 </Routes></SessionProvider></MemoryRouter>)}
it('keeps browsing public while requiring a validated user for personal routes',async()=>{
 const view=guarded('/browse');expect(screen.getByText('Public browse')).toBeInTheDocument();view.unmount()
 guarded('/protected');expect(await screen.findByText('Sign in')).toBeInTheDocument();expect(screen.queryByText('Private content')).not.toBeInTheDocument()
})
it('denies admin access based on user-editable metadata',async()=>{
 mock.getUser.mockResolvedValue({data:{user:{id:'user',app_metadata:{},user_metadata:{role:'admin'}}}})
 guarded('/protected',true);expect(await screen.findByText('Home')).toBeInTheDocument()
})
it('lets current administrators access both staff and personal routes',async()=>{
 mock.getUser.mockResolvedValue({data:{user:{id:'admin',app_metadata:{role:'admin'}}}})
 guarded('/protected',true);expect(await screen.findByText('Private content')).toBeInTheDocument()
})
it('does not restore an old user after sign-out races session validation',async()=>{
 let resolve;mock.getUser.mockReturnValue(new Promise(r=>{resolve=r}))
 function Reader(){const {user,loading}=useSession();return <p>{loading?'Checking':user?'Signed in':'Anonymous'}</p>}
 render(<MemoryRouter><SessionProvider><Reader/></SessionProvider></MemoryRouter>)
 act(()=>mock.changed('SIGNED_OUT'))
 await act(async()=>resolve({data:{user:{id:'stale',app_metadata:{role:'admin'}}}}))
 expect(screen.getByText('Anonymous')).toBeInTheDocument()
})
it('coalesces focus reads and never publishes a stale private result after a mutation',async()=>{
 let resolveFirst;const load=vi.fn().mockImplementationOnce(()=>new Promise(r=>{resolveFirst=r})).mockResolvedValue('fresh')
 function Reader(){const r=useRefreshable(load,'private',{privateData:true,intervalMs:0});return <p>{r.data??'Empty'}</p>}
 render(<Reader/>)
 fireEvent.focus(window);fireEvent.focus(window)
 expect(load).toHaveBeenCalledTimes(1)
 act(()=>window.dispatchEvent(new Event(WORKFLOW_CHANGED)))
 await act(async()=>resolveFirst('stale'))
 expect(await screen.findByText('fresh')).toBeInTheDocument();expect(screen.queryByText('stale')).not.toBeInTheDocument()
 expect(load).toHaveBeenCalledTimes(2)
})
it('ignores responses after a resource key changes',async()=>{
 let resolveOld;const old=vi.fn(()=>new Promise(r=>{resolveOld=r}));const next=vi.fn().mockResolvedValue('new item')
 function Reader({id}){const r=useRefreshable(id==='old'?old:next,id,{intervalMs:0});return <p>{r.data??'Loading'}</p>}
 const view=render(<Reader id="old"/>);view.rerender(<Reader id="new"/>);await screen.findByText('new item')
 await act(async()=>resolveOld('old item'));expect(screen.getByText('new item')).toBeInTheDocument()
})
it('skips polling while the tab is hidden',async()=>{
 const load=vi.fn().mockResolvedValue('data')
 function Reader(){const r=useRefreshable(load,'poll',{intervalMs:30000});return <p>{r.data??'Loading'}</p>}
 render(<Reader/>);await screen.findByText('data');vi.useFakeTimers()
 const descriptor=Object.getOwnPropertyDescriptor(document,'visibilityState')
 Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
 act(()=>vi.advanceTimersByTime(60000));expect(load).toHaveBeenCalledTimes(1)
 if(descriptor)Object.defineProperty(document,'visibilityState',descriptor);else delete document.visibilityState
})
