const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const status=p=>p.qty===0?'Out of stock':p.qty<=p.min?'Low stock':'In stock';
const incoming=p=>p.order?p.order.qty-p.order.received:0;
const suggested=p=>Math.max(0,p.target-p.qty-incoming(p));
const date=t=>new Date(t).toLocaleString();
const tabs=['Inventory','Restocking','Activity','Settings','Analytics','Notifications'];
const scopes=['mine','demo'];
let store=scopes.includes(localStorage.stockroomScope)?localStorage.stockroomScope:'demo',data,tab=0,filter='',critical=false,query='',sort='',limit=100,part,action,operation,pending='',saving=false,setup=false,stream,timer,users=[],epoch=0,mode="signin",days=30;
async function api(path,body){
 const response=await fetch(path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json','X-Stockroom':'1'},body:JSON.stringify(body)});
 const result=await response.json();if(!response.ok){const e=Error(result.error||'Request failed.');e.status=response.status;throw e}return result;
}
const url=()=>'/api/stock?store='+store+'&limit='+limit+'&days='+days;
const say=(s,err=false)=>{$('message').textContent=s;$('message').style.color=err?'#b13633':''};
async function init(){
 try{
  const a=await api('/api/auth');setup=a.setup;
  setMode(setup?'signup':'signin');
  $('login').hidden=!!a.account;$('workspace').hidden=!a.account;
  if(a.account)await load();
 }catch(e){$('loginError').textContent=e.message}
}
function setMode(next){
 mode=next;const signing=mode==='signup';
 $('signinMode').classList.toggle('active',!signing);$('signupMode').classList.toggle('active',signing);
 $('loginTitle').textContent=signing?(setup?'Set up your stockroom':'Request an account'):'Sign in';
 $('authHint').textContent=signing?(setup?'Create the first manager account.':'Choose your role. A manager must approve your request.'): 'Use your approved team account.';
 $('loginButton').textContent=signing?(setup?'Create manager account':'Request account'):'Sign in';
 $('loginRole').disabled=setup&&signing;
 if(setup&&signing)$('loginRole').value='manager';
 $('loginForm').elements.password.autocomplete=signing?'new-password':'current-password';
 $('loginError').textContent='';
}
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget;$('loginButton').disabled=true;
 $('loginError').textContent='';
 try{const result=await api(mode==='signup'?(setup?'/api/setup':'/api/signup'):'/api/login',Object.fromEntries(new FormData(f)));f.reset();if(result.pending){setMode('signin');$('loginError').textContent='Request submitted. Ask your manager to approve it.'}else{tab=0;await init()}}
 catch(e){$('loginError').textContent=e.message}finally{$('loginButton').disabled=false}
});
async function load(){
 const n=++epoch;
 try{
  const result=await api(url());if(n!==epoch)return;
  const previous=data&&data.room===result.room&&data.user===result.user?new Set(data.alerts.filter(a=>a.unread).map(a=>a.sku+':'+a.revision)):null;
  data=result;
  if(previous&&data.alerts.some(a=>a.unread&&!previous.has(a.sku+':'+a.revision)))say('New low-stock alert. Open Alerts to review.');
  $('sync').textContent='Updated '+new Date().toLocaleTimeString();
  render();
 }catch(e){if(n!==epoch)return;if(e.status===401){stopScan();$('dialog').close();await init()}else say(e.message,true)}
}
const button=(label,a,opts='')=>'<button type="button" data-action="'+esc(a)+'" '+opts+'>'+esc(label)+'</button>';
const nav=(mobile=false)=>tabs.slice(0,mobile?5:6).map((t,i)=>button(t,'tab:'+i,'class="'+(i===tab?'selected':'')+'"')).join('');
const states=['All parts','In stock','Low stock','Out of stock'];
const badge=p=>'<span class="badge tone'+states.indexOf(status(p))+'">'+status(p)+'</span>';
function selectRows(){
 if(!data)return [];
 let items=data.items.filter(p=>tab!==1||p.qty<=p.min||p.request||p.order);
 items=items.filter(p=>(!filter||status(p)===filter)&&(!critical||p.critical)&&[p.name,p.sku,p.bin,p.order?.supplier,p.order?.ref].join(' ').toLowerCase().includes(query));
 if(sort)items.sort((a,b)=>sort==='qty'?a.qty-b.qty:String(a[sort]).localeCompare(String(b[sort])));
 return items;
}
const history=()=>data.events.filter(e=>[e.entity,e.part.name,e.part.bin,e.note,e.who,e.kind].join(' ').toLowerCase().includes(query));
async function refreshUsers(){
 if(data?.role!=='manager')return;
 try{users=(await api('/api/users')).results; if(tab===3)render()}catch(e){say(e.message,true)}
}
function render(){
 if(!data)return;
 const manager=data.role==='manager',items=data.items;
 $('nav').innerHTML=nav();$('bottom').innerHTML=nav(true);$('role').textContent=data.role[0].toUpperCase()+data.role.slice(1);$('username').textContent=data.user;$('title').textContent=tabs[tab];
 $('storeButton').textContent=$('mobileStore').textContent=data.demo?'Demo store':'My store';
 $('banner').innerHTML='<span>'+ (data.demo?'Sample inventory · shared demo store':'Operational inventory · shared team store')+'</span>'+button(data.demo?'Open my store':'Open demo','switch');
 $('add').hidden=!manager||tab>1;document.querySelector('[data-action=scan]').hidden=tab>=3;
 $('unread').textContent=data.alerts.filter(a=>a.unread).length;
 $('stats').hidden=tab!==0;$('stats').innerHTML=states.map((s,i)=>'<button class="stat '+((filter===s||!filter&&!i)?'active':'')+'" data-action="filter:'+i+'"><span class="tile tone'+i+'">'+['▦','✓','!','×'][i]+'</span><span>'+s+'<strong>'+items.filter(p=>!i||status(p)===s).length+'</strong></span></button>').join('');
 $('settings').hidden=tab<3;$('panel').hidden=tab>=3;$('critical').hidden=tab>=2;$('critical').className=critical?'picked':'';$('sort').parentElement.hidden=tab>=2;
 if(tab===4){renderAnalytics();return}
 if(tab===5){renderAlerts();return}
 if(tab===3){
  const checked=items.filter(p=>p.checked),important=items.filter(p=>p.critical);
  $('settings').innerHTML='<section class="panel"><h2>My account</h2><p>'+esc(data.user)+' · '+esc(data.role)+'</p>'+button('Sign out','logout')+'</section><section class="panel"><h2>Inventory verification</h2><p>Critical parts available: '+important.filter(p=>p.qty>0).length+' / '+important.length+'</p><p>Latest counts matching recorded stock: '+checked.filter(p=>p.variance===0).length+' / '+checked.length+'</p></section>'+(manager?'<section class="panel"><h2>Team accounts</h2><p>Managers maintain inventory and approve restocking. Staff receive and issue goods. Workers issue parts and request restock.</p>'+button('Create account','user')+users.map(u=>'<div class="account-row"><div><strong>'+esc(u.username)+'</strong><small>'+esc(u.role)+' · '+esc(u.status)+'</small></div>'+(u.status==='pending'?'<div class="actions">'+button('Approve','approve','data-username="'+esc(u.username)+'" class="primary"')+button('Reject','reject','data-username="'+esc(u.username)+'"')+'</div>':'')+'</div>').join('')+'</section>':'');
  return;
 }
 if(tab===2){
  $('rows').innerHTML=history().map(e=>'<div class="event"><span class="evicon tone'+(e.delta>0?1:2)+'">'+(e.delta>0?'+':e.delta<0?'−':'·')+'</span><span><strong>'+esc(e.kind+' · '+e.part.name)+'</strong><small>'+esc(e.note)+'</small><small>'+esc(date(e.time)+' · '+e.who)+'</small></span><span><strong>'+esc(e.delta)+'</strong><small>Bal. '+e.part.qty+'</small></span></div>').join('')||'<p class="empty">No activity matches.</p>';
  $('footer').innerHTML=history().length+' entries'+(data.more?button('Load older','more'):'');return;
 }
 const rows=selectRows();
 $('rows').innerHTML='<div class="head grid"><span>Part / SKU</span><span>Bin</span><span>On hand</span><span>'+ (tab?'Incoming':'Minimum')+'</span><span>Status</span><span></span></div>'+rows.map(p=>'<button class="grid row" data-action="part" data-sku="'+esc(p.sku)+'"><span class="name"><strong>'+esc(p.name)+(p.critical?' <span class="star">★</span>':'')+'</strong><small>'+esc(p.sku)+'<span class="mobile"> · '+esc(p.bin)+'</span></small></span><span class="bin">'+esc(p.bin)+'</span><span class="qty"><b>'+p.qty+'</b><small class="mobile">'+(tab?incoming(p)+' due':'Min '+p.min)+'</small></span><span class="minimum">'+(tab?incoming(p):p.min)+'</span><span class="status">'+(tab?(p.request?'<span class="badge tone2">Requested</span>':p.order?'<span class="badge tone0">'+esc('Due '+p.order.due.slice(5))+'</span>':'<span class="badge tone2">To order</span>'):badge(p))+'</span><span class="wide">›</span></button>').join('')+(!rows.length?'<div class="empty"><h3>No matching parts</h3><p>'+(manager?'Add a part or change the filters.':'Change the filters.')+'</p></div>':'');
 $('footer').textContent=rows.length+' parts · ★ Critical';
}
function renderAlerts(){
 const list=data.alerts,unread=list.filter(a=>a.unread).length;
 $('settings').innerHTML='<section class="panel"><div class="section-top"><div><h2>Low-stock notifications</h2><p>'+unread+' unread · '+list.length+' active shortages</p></div>'+button('Mark all read','read-all',unread?'':'disabled')+'</div><p>Alerts remain active until stock exceeds its minimum. Reading does not resolve a shortage.</p>'+list.map(a=>'<div class="account-row"><div><strong>'+esc(a.name)+' '+(a.unread?'<span class="unread-dot" aria-label="Unread"></span>':'')+'</strong><small>'+esc(a.sku)+' · '+a.qty+' on hand / '+a.min+' minimum'+(a.critical?' · Critical':'')+'</small><span class="badge tone'+(a.qty===0?3:2)+'">'+(a.qty===0?'Out of stock':'Low stock')+'</span></div><div class="actions">'+button('View part','part','data-sku="'+esc(a.sku)+'"')+(a.unread?button('Mark read','read-alert','data-sku="'+esc(a.sku)+'" data-revision="'+a.revision+'"'):'')+'</div></div>').join('')+(list.length?'':'<div class="empty">No active shortages.</div>')+'</section>';
}
function stockHealth(a){
 const available=a.totalParts-a.out;
 const rate=a.totalParts?Number((100*available/a.totalParts).toFixed(1))+'%':'&mdash;';
 const groups=[['Healthy',a.healthy,'healthy'],['Low stock',a.low,'low'],['Out of stock',a.out,'out']];
 const bars=!a.totalParts?'':groups.map(([label,count,tone])=>
  '<div class="health-row"><span>'+label+'</span><div class="health-track" aria-hidden="true"><i class="health-'+tone+'" style="width:'+100*count/a.totalParts+'%"></i></div><b>'+count+'</b></div>'
 ).join('');
 return '<div class="stock-health"><div class="metric"><small>In-stock rate</small><strong>'+rate+'</strong><small>'+
  (a.totalParts?available+' of '+a.totalParts+' parts have stock':'No parts yet')+
  '</small></div><div><h3>Parts by stock level</h3>'+(a.totalParts?bars:'<p>Add parts to see stock levels.</p>')+'</div></div>';
}
function renderAnalytics(){
 const a=data.analytics,metric=(label,value)=>'<div class="metric"><small>'+label+'</small><strong>'+value+'</strong></div>';
 const max=Math.max(1,...a.daily.flatMap(d=>[d.issued,d.received]));
 // Bars represent day totals; accessible text provides exact quantities.
 $('settings').innerHTML='<section class="panel"><div class="section-top"><h2>Inventory overview</h2><span class="badge tone0">Current stock</span></div><div class="metrics">'+metric('Unique parts',a.totalParts)+metric('Units on hand',a.totalUnits)+metric('Healthy',a.healthy)+metric('Low stock',a.low)+metric('Out of stock',a.out)+metric('Critical available',a.availableCritical+' / '+a.critical)+'</div>'+stockHealth(a)+'</section><section class="panel"><div class="section-top"><h2>Stock movement</h2><div class="periods">'+[7,30,90].map(n=>button(n+'d','period:'+n,'class="'+(n===days?'primary':'')+'"')).join('')+'</div></div><div class="metrics">'+metric('Units issued',a.issued)+metric('Units received',a.received)+metric('Count adjustments (units)',a.adjusted)+'</div><div class="legend"><span>● Received</span><span>● Issued</span></div><div class="chart" aria-label="Daily stock movement">'+a.daily.map(d=>'<div class="chart-day" title="'+d.day+': '+d.received+' received, '+d.issued+' issued"><i style="height:'+100*d.received/max+'%"></i><i style="height:'+100*d.issued/max+'%"></i></div>').join('')+'</div><div class="chart-axis"><small>'+a.daily[0].day+'</small><small>'+a.daily.at(-1).day+'</small></div><p>UTC calendar days. Opening stock and count adjustments are excluded from received/issued totals.</p><details><summary>Daily movement figures</summary>'+a.daily.map(d=>'<p>'+d.day+' · '+d.received+' received · '+d.issued+' issued</p>').join('')+'</details></section><section class="panel"><h2>Most issued parts</h2>'+a.top.map(p=>'<div class="top-part"><span>'+esc(p.name)+' <small>'+esc(p.sku)+'</small></span><strong>'+p.units+' units</strong><div class="track"><div style="width:'+100*p.units/a.top[0].units+'%"></div></div></div>').join('')+(a.top.length?'':'<p>No stock issued during this period.</p>')+'</section><section class="panel"><h2>Restocking & verification</h2><div class="metrics">'+metric('Pending requests',a.requests)+metric('Open orders',a.orders)+metric('Overdue orders',a.overdue)+metric('Units incoming',a.incoming)+metric('Latest counts matching',a.matched+' / '+a.checked)+metric('Count events (period)',a.counts)+'</div></section>';
}
function navigate(i){tab=i;filter='';critical=false;query='';$('search').value='';render();if(i===3)refreshUsers()}
const input=(label,name,value='',type='text',extra='')=>'<label class="field">'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" required '+extra+'></label>';
const number=(label,name,value=0,min=0,max=9999999)=>input(label,name,value,'number','min="'+min+'" max="'+max+'" step="1"');
const note=(label='Reason')=>input(label,'note','','text','maxlength="160"');
function open(a,p){
 stopScan();part=p;action=a;operation=crypto.randomUUID();pending='';
 $('dialogTitle').textContent=a==='part'?p.name:({Add:'Add part',Edit:'Edit part',Delete:'Delete spare part?',Issue:'Issue stock',Receive:'Receive delivery',Count:'Verify physical count',Order:'Record approved order',Request:'Request restock',Reject:'Reject request',Cancel:'Close outstanding order',scan:'Find a part',user:'Create team account'})[a]||a;
 const summary=p?'<p class="sub">'+esc(p.sku+' · Bin '+p.bin+' · '+p.qty+' on hand')+'</p>':'';
 let html='';
 if(a==='part'){
  const manager=data.role==='manager',receive=data.role!=='worker';
  html='<div class="stack">'+badge(p)+(p.qty<=p.min?'<div class="advice">Suggested additional units: '+suggested(p)+'</div>':'')+(p.request?'<div class="order">Request: '+p.request.qty+' units · '+esc(p.request.note)+'</div>':'')+(p.order?'<div class="order">'+esc(p.order.ref+' · '+p.order.supplier)+'<p>'+incoming(p)+' units outstanding · due '+esc(p.order.due)+'</p></div>':'')+
  button('Issue stock','Issue','class="primary" '+(p.qty?'':'disabled'))+
  (!p.order&&!p.request?button('Request restock','Request'):'')+
  (manager&&!p.order?button(p.request?'Approve & record order':'Record order','Order'):'')+
  (manager&&p.request?button('Reject request','Reject'):'')+
  (receive&&p.order?button('Receive delivery','Receive'):'')+
  (manager&&p.order?button('Close remaining order','Cancel'):'')+
  (manager?button('Verify physical count','Count')+button('Edit part','Edit')+
   (p.order||p.request?'<small>Resolve the open order or request before deleting this part.</small>':button('Delete part','Delete','class="delete-part"')):'')+'</div>';
 }else if(a==='scan'){
  html='<div class="stack"><video id="video" playsinline muted hidden></video><p id="camera">Enter a product code or use a camera on supported devices.</p><form id="scanForm" class="stack">'+input('Part code','sku')+'<button class="primary">Find part</button></form>'+button('Start camera','camera')+'</div>';
 }else{
  if(a==='Add'||a==='Edit') html=input('Part name','name',p?.name)+(!p?input('Part code','sku'): '')+input('Storage bin','bin',p?.bin)+(!p?number('Opening quantity','qty'): '')+'<div class="pair">'+number('Minimum','min',p?.min??2)+number('Target','target',p?.target??10,1)+'</div><label class="checkbox"><input type="checkbox" name="critical" '+(p?.critical?'checked':'')+'> Critical part</label>';
  if(a==='Delete')html='<p>Remove <strong>'+esc(p.name)+'</strong> and its '+p.qty+' units from this store? Activity history will remain. This cannot be undone.</p>';
  if(a==='Issue')html=number('Units to issue','qty',1,1,p.qty)+note('Work order or reason');
  if(a==='Count')html='<p>Enter the actual shelf quantity. The difference will appear in Activity.</p>'+number('Physical count','qty',p.qty)+note('Count reference');
  if(a==='Request')html=number('Units requested','qty',suggested(p)||1,1)+note('Why needed');
  if(a==='Reject'||a==='Cancel')html=note('Reason');
  if(a==='Order')html='<p>Record the purchase order after approval. No order is sent automatically.</p>'+input('Supplier','supplier')+input('Order reference','ref')+number('Units ordered','qty',p.request?.qty||suggested(p)||1,1)+input('Expected delivery','due','','date');
  if(a==='Receive')html='<p>'+incoming(p)+' outstanding. Rejected units stay outstanding.</p><div class="pair">'+number('Accepted','qty',incoming(p),0,incoming(p))+number('Rejected','rejected',0,0,incoming(p))+'</div>'+input('Delivery reference','note')+'<label class="field">Rejection reason (if any)<input name="reason"></label>';
  if(a==='user')html=input('Username','username','','text','pattern="[a-z0-9_.-]{3,32}"')+input('Initial password','password','','password','minlength="10" maxlength="128"')+'<label class="field">Role<select name="role"><option>staff</option><option>worker</option><option>manager</option></select></label>';
  html='<form class="stack" id="actionForm">'+html+'<p id="formError" role="alert" class="error"></p>'+(a==='Delete'?'<button class="delete-confirm">Delete part</button>'+button('Cancel','close'):'<button class="primary">Save</button>')+'</form>';
 }
 $('detail').innerHTML=summary+html;
 if(!$('dialog').open)$('dialog').showModal();
 $('actionForm')?.addEventListener('submit',save);
 $('scanForm')?.addEventListener('submit',e=>{e.preventDefault();find(new FormData(e.currentTarget).get('sku'))});
}
async function save(e){
 e.preventDefault();if(saving)return;
 const form=e.currentTarget,fields=Object.fromEntries(new FormData(form));
 for(const k of ['qty','rejected','min','target'])if(k in fields)fields[k]=Number(fields[k]);
 fields.critical=fields.critical==='on';
 const payload=action==='user'?fields:{...fields,kind:action,sku:part?.sku||fields.sku,version:part?.version??0,op:operation};
 if(pending&&pending!==JSON.stringify(payload)){$('formError').textContent='Previous save uncertain. Check Activity before changing the request.';return}
 pending=JSON.stringify(payload);saving=true;form.querySelector('button').disabled=true;
 try{await api(action==='user'?'/api/users':url(),payload);$('dialog').close();say(action==='Delete'?'Part deleted.':'Saved successfully.');await load();if(tab===3)refreshUsers()}
 catch(e){if(e.status&&e.status<500)pending='';if(e.status===409&&action!=='user'){$('dialog').close();say(e.message,true);await load()}else $('formError').textContent=e.message}
 finally{saving=false;form.querySelector('button').disabled=false}
}
function find(code){const p=data.items.find(p=>p.sku.toLowerCase()===String(code).trim().toLowerCase());if(p)open('part',p);else $('camera').textContent='No matching SKU.'}
function stopScan(){clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());stream=null}
async function scan(){
 try{
  if(!window.BarcodeDetector||!navigator.mediaDevices)throw Error('Camera scanning unavailable; type the code or use a USB scanner.');
  const detector=new BarcodeDetector();stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});if(action!=='scan'||!$('dialog').open){stopScan();return}
  const video=$('video');video.hidden=false;video.srcObject=stream;await video.play();
  async function tick(){if(!stream)return;try{const r=await detector.detect(video);if(r.length){stopScan();find(r[0].rawValue);return}timer=setTimeout(tick,250)}catch{stopScan();if($('camera'))$('camera').textContent='Camera failed. Use manual entry.'}}tick();
 }catch(e){if($('camera'))$('camera').textContent=e.message}
}
function download(){
 const rows=tab===2?[['Part','SKU','Action','Reference','Delta','Balance','Operator','Time'],...history().map(e=>[e.part.name,e.entity,e.kind,e.note,e.delta,e.part.qty,e.who,new Date(e.time).toISOString()])]:[['SKU','Part','Bin','Quantity','Minimum','Target','Incoming','Requested'],...selectRows().map(p=>[p.sku,p.name,p.bin,p.qty,p.min,p.target,incoming(p),p.request?.qty||0])];
 const csv=rows.map(r=>r.map(x=>'"'+(typeof x==='string'&&/^\s*[=+@-]/.test(x)?"'":'')+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='stockroom.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]');if(!b||saving)return;
 const a=b.dataset.action;
 if(a==='signin'||a==='signup')return setMode(a);
 if(a==='approve'||a==='reject'){try{await api('/api/users/review',{username:b.dataset.username,decision:a==='approve'?'active':'rejected'});await refreshUsers();say('Account request updated.')}catch(e){say(e.message,true)}return}
 if(a==='read-alert'||a==='read-all'){try{await api('/api/alerts/read?store='+store,a==='read-all'?{all:true}:{sku:b.dataset.sku,revision:Number(b.dataset.revision)});await load()}catch(e){say(e.message,true);await load()}return}
 if(a.startsWith('period:')){days=Number(a.split(':')[1]);return load()}

 if(a.startsWith('tab:'))return navigate(Number(a.split(':')[1]));
 if(a.startsWith('filter:')){const s=states[Number(a.split(':')[1])];filter=filter===s||s===states[0]?'':s;return render()}
 if(a==='switch'){store=store==='mine'?'demo':'mine';localStorage.stockroomScope=store;limit=100;query='';$('search').value='';return load()}
 if(a==='refresh')return load();
 if(a==='logout'){try{await api('/api/logout',{});data=null;users=[];epoch++;stopScan();$('dialog').close();await init()}catch(e){say(e.message,true)}return}
 if(a==='critical'){critical=!critical;return render()}
 if(a==='more'){limit=Math.min(10000,limit+500);return load()}
 if(a==='export')return download();
 if(a==='part')return open('part',data.items.find(x=>x.sku===b.dataset.sku));
 if(a==='close'){$('dialog').close();return}
 if(a==='camera')return scan();
 if(['Add','scan','user'].includes(a))return open(a);
 if(['Delete','Edit','Count','Issue','Order','Request','Reject','Cancel','Receive'].includes(a))return open(a,part);
});
$('dialog').addEventListener('close',stopScan);
$('dialog').addEventListener('cancel',e=>{if(saving)e.preventDefault()});
$('search').addEventListener('input',e=>{query=e.target.value.trim().toLowerCase();render()});
$('sort').addEventListener('change',e=>{sort=e.target.value;render()});
setInterval(()=>{if(data&&!document.hidden&&!saving&&!$('dialog').open)load()},20000);
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
init();
