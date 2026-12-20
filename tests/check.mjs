import {test} from 'node:test'
import assert from 'node:assert/strict'
import {openDB} from '../db/database.js'
import {access,write,read,Conflict,Denied} from '../app/ledger.js'
import {state,waiting,suggest,Invalid} from '../app/model.js'
const user={email:'a@example.test',userId:'A'},other={email:'b@example.test',userId:'B'}
const add={kind:'Add',sku:'abc',bin:'A1',name:'Bearing',qty:6,min:3,target:10,version:0,critical:true}
const issue={sku:'ABC',kind:'Issue',qty:3,note:'M1',version:1}
const order={sku:'ABC',kind:'Order',version:1,qty:6,due:'2027-03-01',supplier:'Workshop',ref:'PO-12'}
const receipt={sku:'ABC',kind:'Receive',version:2,qty:2,rejected:2,note:'GR-2',reason:'Dent'}
const id=()=>crypto.randomUUID()
async function context(){
 const db=openDB(),a=await access(db,user,'mine')
 const save=(obj,actor=a)=>write(db,actor,{op:id(),...obj})
 const get=async()=>await read(db,a,100)
 const part=async()=>(await get()).items[0]
 const grant=async(role='staff',version=0)=>save({kind:'Member',email:other.email,role,version})
 await save(add)
 return {a,db,get,save,part,grant}
}
test('threshold fires at equality and accounts for incoming',async()=>{
 const {save,part}=await context();await save(issue)
 assert.equal(state(await part()),'Low stock');assert.equal(suggest(await part()),7)
 await save({...order,version:2});assert.equal(suggest(await part()),1)
})
test('empty shelf is flagged and dated',async()=>{
 const {save,part}=await context();await save({...issue,qty:6});assert.equal(state(await part()),'Out of stock');assert.ok((await part()).emptySince)
})
test('part code is normalized and unique',async()=>{
 const {save,get}=await context();await assert.rejects(save({...add,sku:' ABC '}),Conflict);assert.equal((await get()).items.length,1)
})
test('invalid movements leave the ledger untouched',async()=>{
 const {save,get}=await context();for(const qty of [-1,0,7,1.2,'2',null])await assert.rejects(save({...issue,qty}),Invalid)
 assert.equal((await get()).events.length,1)
})
test('two issuers racing for the same stock cannot overwrite each other',async()=>{
 const {save,part,get}=await context();const out=await Promise.allSettled([save({...issue,qty:5}),save({...issue,qty:5})])
 assert.equal(out.filter(o=>o.status==='fulfilled').length,1);assert.equal((await part()).qty,1);assert.equal((await get()).events.length,2)
})
test('same operation retry succeeds once, changed payload conflicts',async()=>{
 const {save,part}=await context();const b={...issue,op:id()};await save(b);await save(b);assert.equal((await part()).qty,3);await assert.rejects(save({...b,qty:1}),Conflict)
})
test('receipt accepts good units only and closes after replacements',async()=>{
 const {save,part}=await context();await save(order);await save(receipt)
 assert.equal((await part()).qty,8);assert.equal(waiting(await part()),4)
 await save({...receipt,note:'GR-3',version:3,qty:4,rejected:0})
 assert.equal((await part()).qty,12);assert.equal((await part()).order,null)
})
test('receipt cannot exceed outstanding and requires rejection reason',async()=>{
 const {save}=await context();await save(order);await assert.rejects(save({...receipt,qty:5}),Invalid);await assert.rejects(save({...receipt,reason:''}),Invalid)
})
test('duplicate delivery reference blocked even with fresh operation id',async()=>{
 const {save}=await context();await save(order);await save(receipt);await assert.rejects(save({...receipt,version:3,note:'gr-2'}),Invalid)
})
test('count stores variance, actor, and new balance',async()=>{
 const {save,part,get}=await context();await save({...issue,kind:'Count',qty:4});assert.equal((await part()).variance,-2);assert.equal((await get()).events[0].who,user.email);assert.equal((await part()).qty,4)
})
test('close remainder preserves accepted units',async()=>{
 const {save,part}=await context();await save(order);await save(receipt);await save({...issue,version:3,kind:'Cancel'});assert.equal((await part()).qty,8);assert.equal((await part()).order,null)
})
test('unauthorized store is inaccessible and demo is isolated',async()=>{
 const {db,a}=await context();await assert.rejects(access(db,other,a.room),Denied)
 assert.equal((await read(db,await access(db,other,'mine'),10)).items.length,0)
 assert.equal((await read(db,await access(db,user,'demo'),10)).items.length,12)
})
test('staff cannot change counts, order or grant access, revocation takes effect at commit',async()=>{
 const {db,a,save,grant}=await context();await grant();const staff=await access(db,other,a.room)
 await assert.rejects(save({...issue,kind:'Count'},staff),Invalid)
 await assert.rejects(save(order,staff),Invalid)
 await assert.rejects(save({kind:'Member'},staff),Denied)
 await save(issue,staff);await grant('removed',1)
 await assert.rejects(save({...issue,version:2},staff),Denied);await assert.rejects(access(db,other,a.room),Denied)
})
test('manager edits preserve quantity and history',async()=>{
 const {db,a,save,grant,part,get}=await context();await grant('manager');const manager=await access(db,other,a.room)
 await save({...add,kind:'Edit',qty:500,version:1,bin:'B4'},manager)
 assert.equal((await part()).qty,6);assert.equal((await part()).bin,'B4');assert.equal((await get()).events[1].part.bin,'A1')
})
test('one active order per part and valid calendar date',async()=>{
 const {save}=await context();await assert.rejects(save({...order,due:'2027-02-29'}),Invalid);await save(order);await assert.rejects(save({...order,version:2}),Invalid)
})
