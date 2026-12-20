import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDB} from '../db/database.js';
import {serve,assets} from '../server.mjs';
import {once} from 'node:events';
test('Express shared inventory, authentication and 3 server-enforced roles',async()=>{
 const db=openDB();const server=serve(db,3197);await once(server,'listening');
 const base='http://127.0.0.1:3197',stock='/api/stock?store=mine',pw='Testing-123456';
 async function request(path,body,cookie='',extra={}){
  return fetch(base+path,{...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)}),headers:{'Content-Type':'application/json','X-Stockroom':'1',cookie,...extra}});
 }
 async function login(username,password=pw){
  const response=await request('/api/login',{username,password});
  assert.equal(response.status,200);return response.headers.get('set-cookie').split(';')[0];
 }
 const op=(kind,version,fields={})=>({kind,version,sku:'BRG',op:crypto.randomUUID(),...fields});
 try{
  for(const path of Object.keys(assets)){const r=await request(path);assert.equal(r.status,200);assert.ok((await r.arrayBuffer()).byteLength>80)}
  assert.equal((await request(stock)).status,401);
  let r=await request('/api/setup',{username:'manager',password:pw});assert.equal(r.status,200);let manager=r.headers.get('set-cookie').split(';')[0];
  assert.equal((await request('/api/setup',{username:'intruder',password:pw})).status,409);
  assert.equal((await request('/api/login',{username:'manager',password:'incorrect'})).status,401);
  for(const role of ['staff','worker'])assert.equal((await request('/api/users',{username:role,password:pw,role},manager)).status,200);
  const staff=await login('staff'),worker=await login('worker');
  const add=op('Add',0,{name:'Bearing',qty:6,min:2,target:12,bin:'A1',critical:true});
  assert.equal((await request(stock,add,manager,{origin:'https://wrong.test'})).status,403);
  assert.equal((await request(stock,add,worker)).status,403);
  assert.equal((await request(stock,add,manager)).status,200);
  assert.equal((await request(stock,add,manager)).status,200);
  assert.equal((await request('/api/users',{username:'bad',role:'manager',password:pw},worker)).status,403);
  assert.equal((await request(stock,op('Issue',1,{qty:5,note:'WO-1'}),worker)).status,200);
  assert.equal((await request(stock,op('Count',2,{qty:3,note:'bad'}),staff)).status,403);
  const req=op('Request',2,{qty:11,note:'Below minimum'});
  assert.equal((await request(stock,req,worker)).status,200);
  assert.equal((await request(stock,op('Delete',3),manager)).status,400);
  const order=op('Order',3,{qty:11,ref:'PO-1',supplier:'Test',due:'2027-01-01'});
  assert.equal((await request(stock,order,staff)).status,403);
  assert.equal((await request(stock,order,manager)).status,200);
  const receive=op('Receive',4,{qty:6,rejected:2,note:'DN1',reason:'Damaged'});
  assert.equal((await request(stock,receive,worker)).status,403);
  assert.equal((await request(stock,receive,staff)).status,200);
  assert.equal((await request(stock,receive,staff)).status,200);
  const d=await (await request(stock,undefined,manager)).json();
  assert.equal(d.items[0].qty,7);assert.equal(d.items[0].order.qty-d.items[0].order.received,5);assert.equal(d.events.length,5);
  assert.deepEqual(d.events.map(e=>e.who),['staff','manager','worker','worker','manager']);
  for(const actor of [worker,staff])assert.equal((await request(stock,op('Delete',5),actor)).status,403);
  assert.equal((await request(stock,op('Delete',5),manager)).status,400);
  assert.equal((await request(stock,op('Cancel',5,{note:'Closed'}),manager)).status,200);
  const remove=op('Delete',6);
  assert.equal((await request(stock,remove,manager)).status,200);
  assert.equal((await request(stock,remove,manager)).status,200);
  const after=await (await request(stock,undefined,staff)).json();
  assert.equal(after.items.length,0);
  assert.equal(after.analytics.totalParts,0);
  assert.equal(after.events[0].kind,'Delete');
  assert.equal(after.events[0].delta,-7);
  assert.equal((await request(stock,{...add,op:crypto.randomUUID()},manager)).status,200);
  assert.equal((await request(stock,op('Delete',6),manager)).status,409);
  const restored=await (await request(stock,undefined,manager)).json();
  assert.equal(restored.items[0].version,8);
  const demo='/api/stock?store=demo';
  assert.equal((await request(demo,undefined,manager)).status,403);
  assert.equal((await request(demo,op('Delete',8),manager)).status,403);
  assert.equal((await request('/api/alerts/read?store=demo',{all:true},manager)).status,403);
  const current=await (await request('/api/stock',undefined,manager)).json();
  assert.deepEqual(current.items,restored.items);
  assert.equal((await request('/api/logout',{},worker)).status,200);assert.equal((await request(stock,undefined,worker)).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));db.close()}
});

test('Registration approval, persistent personal alerts, and ledger analytics',async()=>{
 const db=openDB();const server=serve(db,3198);await once(server,'listening');
 const base='http://127.0.0.1:3198',stock='/api/stock?store=mine&days=7&limit=1',pw='Testing-123456';
 async function call(path,body,cookie=''){return fetch(base+path,{...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)}),headers:{'Content-Type':'application/json','X-Stockroom':'1',cookie}})}
 const get=async(cookie,path=stock)=>{const r=await call(path,undefined,cookie);assert.equal(r.status,200);return r.json()};
 const sign=async(username,role)=>{const r=await call('/api/login',{username,password:pw,role});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]};
 const op=(kind,version,fields)=>({kind,version,sku:'MOTOR',op:crypto.randomUUID(),...fields});
 const review=(username,decision,cookie)=>call('/api/users/review',{username,decision},cookie);
 try{
  assert.equal((await call('/api/signup',{username:'worker',role:'worker',password:pw})).status,409);
  const setup=await call('/api/setup',{username:'manager',password:pw});assert.equal(setup.status,200);
  const manager=setup.headers.get('set-cookie').split(';')[0];
  for(const role of ['worker','staff','manager'])assert.equal((await call('/api/signup',{username:'new-'+role,role,password:pw})).status,201);
  assert.equal((await call('/api/login',{username:'new-manager',password:pw})).status,403);
  assert.equal((await review('new-manager','active','')).status,403);
  assert.equal((await review('new-worker','active',manager)).status,200);
  assert.equal((await review('new-staff','active',manager)).status,200);
  assert.equal((await review('new-manager','rejected',manager)).status,200);
  assert.equal((await review('new-manager','active',manager)).status,409);
  assert.equal((await call('/api/login',{username:'new-manager',password:pw})).status,403);
  assert.equal((await call('/api/login',{username:'new-worker',password:pw,role:'manager'})).status,403);
  const worker=await sign('new-worker','worker'),staff=await sign('new-staff','staff');
  assert.equal((await review('new-manager','active',staff)).status,403);
  assert.equal((await get(manager)).analytics.totalParts,0);
  assert.equal((await call(stock,op('Add',0,{name:'Motor',qty:6,min:2,target:12,bin:'B1',critical:true}),manager)).status,200);
  assert.equal((await call(stock,op('Issue',1,{qty:4,note:'Job'}),worker)).status,200);
  let d=await get(worker);assert.equal(d.alerts.length,1);assert.equal(d.alerts[0].unread,true);assert.equal(d.analytics.issued,4);assert.equal(d.analytics.low,1);assert.equal(d.analytics.daily.length,7);
  assert.equal((await call('/api/alerts/read?store=mine',{sku:'MOTOR',revision:2},worker)).status,200);
  assert.equal((await get(worker)).alerts[0].unread,false);
  assert.equal((await get(manager)).alerts[0].unread,true);
  assert.equal((await call(stock,op('Request',2,{qty:10,note:'Low'}),worker)).status,200);
  assert.equal((await get(worker)).alerts[0].unread,false);
  assert.equal((await call(stock,op('Order',3,{qty:10,ref:'PO-2',supplier:'Test',due:'2027-01-01'}),manager)).status,200);
  assert.equal((await call(stock,op('Receive',4,{qty:6,rejected:2,note:'Delivery',reason:'Damage'}),staff)).status,200);
  d=await get(worker);assert.equal(d.alerts.length,0);assert.equal(d.analytics.received,6);assert.equal(d.analytics.incoming,4);
  assert.equal((await call(stock,op('Issue',5,{qty:8,note:'Job 2'}),worker)).status,200);
  d=await get(worker);assert.equal(d.alerts[0].unread,true);assert.equal(d.analytics.out,1);assert.equal(d.analytics.issued,12);assert.equal(d.analytics.top[0].units,12);assert.equal(d.events.length,1);
  assert.equal((await call('/api/alerts/read?store=mine',{sku:'MOTOR',revision:2},worker)).status,409);
  assert.equal((await call('/api/alerts/read?store=mine',{all:true},worker)).status,200);
  assert.equal((await get(worker)).alerts[0].unread,false);
  assert.equal((await call(stock,op('Count',6,{qty:3,note:'Recount'}),manager)).status,200);
  d=await get(manager);assert.equal(d.analytics.adjusted,3);assert.equal(d.analytics.counts,1);assert.equal(d.analytics.received,6);assert.equal(d.analytics.totalUnits,3);assert.equal(d.alerts.length,0);
  const monthly=await get(manager,'/api/stock?days=30');assert.equal(monthly.analytics.daily.length,30);assert.equal(monthly.analytics.totalUnits,3);
  assert.equal((await call('/api/stock?store=mine&days=23',undefined,manager)).status,400);
 }finally{await new Promise(resolve=>server.close(resolve));db.close()}
});
