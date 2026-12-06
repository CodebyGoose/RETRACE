import { beforeEach, describe, expect, it, vi } from 'vitest'
import { submitClaim, fetchMyClaims, fetchAdminData, fetchClaimEvidence, releaseClaim } from '../src/data/claimsApi.js'
const mocks=vi.hoisted(()=>({user:vi.fn(),from:vi.fn(),rpc:vi.fn(),upload:vi.fn(),remove:vi.fn(),invoke:vi.fn(),session:vi.fn()}))
vi.mock('../src/lib/sessionApi.js',()=>({requireUser:(...a)=>mocks.user(...a)}))
vi.mock('../src/lib/supabase.js',()=>({
  supabaseUrl:'https://isolated.example.invalid',supabasePublishableKey:'synthetic-public-key',
  supabase:{from:(...a)=>mocks.from(...a),rpc:(...a)=>mocks.rpc(...a),functions:{invoke:(...a)=>mocks.invoke(...a)},
    storage:{from:()=>({upload:(...a)=>mocks.upload(...a),remove:(...a)=>mocks.remove(...a)})},auth:{getSession:()=>mocks.session()}},
}))
function query(data,error=null){const q={select:vi.fn(()=>q),eq:vi.fn(()=>q),order:vi.fn(()=>q),in:vi.fn(()=>Promise.resolve({data,error})),range:vi.fn(()=>Promise.resolve({data,error}))};return q}
const form={itemId:'item',lostPlace:' Library ',lostDate:'2026-11-29',lostTime:'10:00',identifyingDetails:' private mark '}
beforeEach(()=>{
 vi.clearAllMocks();mocks.user.mockResolvedValue({id:'user',app_metadata:{role:'admin'}})
 mocks.rpc.mockResolvedValue({data:{id:'claim',status:'pending_review'},error:null});mocks.upload.mockResolvedValue({error:null})
 mocks.session.mockResolvedValue({data:{session:{access_token:'synthetic-test-session'}},error:null})
})
describe('controlled claim API',()=>{
 it('calls submit_claim with server-controlled identity and normalized evidence paths',async()=>{
  await submitClaim({...form,evidence:new File(['image'],'untrusted.svg',{type:'image/png'})})
  expect(mocks.upload.mock.calls[0][0]).toMatch(/^user\/[\w-]+\.png$/)
  expect(mocks.rpc).toHaveBeenCalledWith('submit_claim',expect.objectContaining({p_lost_place:'Library',p_identifying_details:'private mark'}))
  expect(mocks.rpc.mock.calls[0][1]).not.toHaveProperty('claimant_id')
  expect(mocks.from).not.toHaveBeenCalled()
 })
 it('rejects invalid evidence and blank details before upload or RPC',async()=>{
  await expect(submitClaim({...form,evidence:new File(['x'],'file.svg',{type:'image/svg+xml'})})).rejects.toThrow('JPG or PNG')
  await expect(submitClaim({...form,identifyingDetails:'  '})).rejects.toThrow('valid loss details')
  expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.upload).not.toHaveBeenCalled()
 })
 it('retains uploaded evidence after an uncertain claim failure',async()=>{
  mocks.rpc.mockResolvedValue({error:new Error('network result unknown')})
  await expect(submitClaim({...form,evidence:new File(['png'],'photo.png',{type:'image/png'})})).rejects.toThrow('network result unknown')
  expect(mocks.remove).not.toHaveBeenCalled()
 })
 it('does not upload for an expired session',async()=>{
  mocks.user.mockRejectedValue(new Error('Please sign in again'))
  await expect(submitClaim(form)).rejects.toThrow('sign in')
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('loads only referenced item IDs and maps collection fields',async()=>{
  const items=query([{id:'item',collection_point:'Campus office',detail_place:'Library',hero_image:'photo.png'}])
  mocks.from.mockImplementation(name=>name==='claims'?query([{id:'claim',item_id:'item'}]):items)
  const claims=await fetchMyClaims()
  expect(items.in).toHaveBeenCalledWith('id',['item'])
  expect(claims[0].item).toMatchObject({collectionPoint:'Campus office',detailPlace:'Library',heroImage:'photo.png'})
 })
 it('skips item reads when there are no claims',async()=>{
  mocks.from.mockReturnValue(query([]));expect(await fetchMyClaims()).toEqual([])
  expect(mocks.from).toHaveBeenCalledTimes(1)
 })
 it('filters own and competing dashboard claims using all personal claim history',async()=>{
  mocks.from.mockReturnValue(query([{item_id:'conflicted'}]))
  mocks.invoke.mockResolvedValue({data:{claims:[{id:'own',item_id:'other',claimant_id:'user'},{id:'rival',item_id:'conflicted',claimant_id:'rival'},{id:'allowed',item_id:'safe',claimant_id:'rival'}]}})
  const data=await fetchAdminData();expect(data.claims.map(c=>c.id)).toEqual(['allowed']);expect(data.conflictedItemIds).toEqual(['conflicted'])
 })
 it('rejects a blank ID without a release RPC',async()=>{
  await expect(releaseClaim('claim',' ')).rejects.toThrow('university ID')
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
})
describe('binary evidence API',()=>{
 it('uses authenticated no-store retrieval and preserves image bytes',async()=>{
  const blob=new Blob(['binary image'],{type:'image/png'})
  fetch.mockResolvedValue({ok:true,blob:async()=>blob})
  expect(await fetchClaimEvidence('claim')).toBe(blob)
  expect(fetch).toHaveBeenCalledWith('https://isolated.example.invalid/functions/v1/get-claim-evidence',expect.objectContaining({cache:'no-store',method:'POST',headers:expect.objectContaining({Authorization:'Bearer synthetic-test-session'})}))
 })
 it('propagates forbidden evidence errors without producing an image',async()=>{
  fetch.mockResolvedValue({ok:false,json:async()=>({error:'Claim evidence unavailable'})})
  await expect(fetchClaimEvidence('claim')).rejects.toThrow('Claim evidence unavailable')
 })
 it('rejects unsupported binary responses',async()=>{
  fetch.mockResolvedValue({ok:true,blob:async()=>new Blob(['html'],{type:'text/html'})})
  await expect(fetchClaimEvidence('claim')).rejects.toThrow('unsupported')
 })
})
