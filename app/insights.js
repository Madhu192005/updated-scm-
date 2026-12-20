const day = t => new Date(t).toISOString().slice(0,10);
const DAY=86400000;
export async function alerts(db,data,username){
 const revisions=(await db.prepare("SELECT entity,MAX(version) revision FROM entries WHERE room=? AND kind IN ('Add','Edit','Issue','Count','Receive') GROUP BY entity").bind(data.room).all()).results;
 const seen=(await db.prepare('SELECT sku,revision FROM alert_reads WHERE room=? AND username=?').bind(data.room,username).all()).results;
 const latest=new Map(revisions.map(r=>[r.entity,r.revision])),read=new Map(seen.map(r=>[r.sku,r.revision]));
 return data.items.filter(p=>p.qty<=p.min).map(p=>{
  const revision=latest.get(p.sku)??0;
  return {sku:p.sku,name:p.name,qty:p.qty,min:p.min,critical:p.critical,revision,unread:read.get(p.sku)!==revision};
 }).sort((a,b)=>a.qty-b.qty||Number(b.critical)-Number(a.critical)||a.sku.localeCompare(b.sku));
}
export async function acknowledge(db,data,username,body){
 const current=await alerts(db,data,username);
 const chosen=body?.all===true?current:current.filter(a=>a.sku===body?.sku&&a.revision===body?.revision);
 if(!chosen.length&&body?.all!==true)return false;
 for(const a of chosen)await db.prepare('INSERT INTO alert_reads VALUES(?,?,?,?) ON CONFLICT(room,username,sku) DO UPDATE SET revision=MAX(revision,excluded.revision)').bind(data.room,username,a.sku,a.revision).run();
 return true;
}
export async function analytics(db,data,days){
 const now=Date.now(),today=Date.parse(day(now)),start=today-(days-1)*DAY;
 const rows=(await db.prepare("SELECT strftime('%Y-%m-%d',time/1000,'unixepoch') day,kind,SUM(delta) delta,COUNT(*) count,SUM(ABS(delta)) absolute FROM entries WHERE room=? AND time>=? AND time<? AND kind IN ('Issue','Receive','Count') GROUP BY day,kind").bind(data.room,start,today+DAY).all()).results;
 const daily=Array.from({length:days},(_,i)=>({day:day(start+i*DAY),issued:0,received:0,adjusted:0}));
 const byDay=new Map(daily.map(d=>[d.day,d]));let counts=0;
 for(const r of rows){const d=byDay.get(r.day);if(r.kind==='Issue')d.issued=-r.delta;else if(r.kind==='Receive')d.received=r.delta;else{d.adjusted=r.absolute;counts+=r.count}}
 const top=(await db.prepare("SELECT entity sku,-SUM(delta) units FROM entries WHERE room=? AND kind='Issue' AND time>=? AND time<? GROUP BY entity ORDER BY units DESC,entity LIMIT 5").bind(data.room,start,today+DAY).all()).results;
 const parts=data.items,checked=parts.filter(p=>p.checked),critical=parts.filter(p=>p.critical);
 return {days,daily,issued:daily.reduce((s,d)=>s+d.issued,0),received:daily.reduce((s,d)=>s+d.received,0),adjusted:daily.reduce((s,d)=>s+d.adjusted,0),counts,
  top:top.map(r=>({...r,name:parts.find(p=>p.sku===r.sku)?.name??r.sku})),
  totalParts:parts.length,totalUnits:parts.reduce((s,p)=>s+p.qty,0),healthy:parts.filter(p=>p.qty>p.min).length,low:parts.filter(p=>p.qty>0&&p.qty<=p.min).length,out:parts.filter(p=>p.qty===0).length,
  requests:parts.filter(p=>p.request).length,orders:parts.filter(p=>p.order).length,overdue:parts.filter(p=>p.order&&p.order.due<day(now)).length,
  incoming:parts.reduce((s,p)=>s+(p.order?p.order.qty-p.order.received:0),0),checked:checked.length,matched:checked.filter(p=>p.variance===0).length,critical:critical.length,availableCritical:critical.filter(p=>p.qty>0).length};
}
