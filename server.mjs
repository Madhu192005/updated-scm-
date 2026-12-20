import express from 'express';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {write,read,access,Conflict,Denied} from './app/ledger.js';
import {Invalid} from './app/model.js';
import {auth} from './auth.js';
import {alerts,acknowledge,analytics} from './app/insights.js';
export const user={userId:'local-stockroom',email:'operator@localhost.test'};
export const assets={'/':'text/html','/client.js':'text/javascript','/style.css':'text/css','/manifest.webmanifest':'application/manifest+json','/icon-192.png':'image/png','/icon-512.png':'image/png','/sw.js':'text/javascript'};
const permissions={manager:['Add','Delete','Edit','Issue','Count','Order','Cancel','Receive','Request','Reject'],staff:['Issue','Receive','Request'],worker:['Issue','Request']};
export function serve(db,port=3186){
 const app=express(),host='127.0.0.1:'+port,security=auth(db),dir=path.dirname(fileURLToPath(import.meta.url));
 app.disable('x-powered-by');
 app.use((req,res,next)=>{
  res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'"});
  if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!=='http://'+host))return res.status(403).json({error:'Use the local address.'});
  if(req.method==='POST'&&(req.get('x-stockroom')!=='1'||!req.is('application/json')))return res.status(403).json({error:'Invalid request'});
  next();
 });
 app.use(express.json({limit:'6kb'}));
 app.get('/api/auth',security.info);app.post('/api/setup',security.setup);app.post('/api/login',security.login);app.post('/api/logout',security.logout);
 app.get('/api/users',security.users);app.post('/api/users',security.create);
 app.post('/api/signup',security.signup);app.post('/api/users/review',security.review);
 app.post('/api/alerts/read',async(req,res)=>{
  const account=await security.current(req);if(!account)return res.status(401).json({error:'Sign in first.'});
  const scope=req.query.store||'mine';if(!['mine','demo'].includes(scope))return res.status(403).json({error:'Invalid store.'});
  const a=await access(db,{...user,email:account.username},scope);const data=await read(db,a,1);
  if(!await acknowledge(db,data,account.username,req.body))return res.status(409).json({error:'Alert changed. Refresh and try again.'});
  res.json({saved:true});
 });
 app.use('/api/stock',async(req,res)=>{
  const account=await security.current(req);
  if(!account)return res.status(401).json({error:'Sign in first.'});
  const scope=req.query.store||'mine';
  if(!['mine','demo'].includes(scope))return res.status(403).json({error:'Invalid store.'});
  // Single shared stockroom; derive actor from the authenticated session.
  // The legacy ledger's owner flag grants access to the shared storage namespace.
  // All business permissions are independently enforced immediately below.
  const a=await access(db,{...user,email:account.username},scope); a.user.userId=account.username;
  if(req.method==='GET'){
   const limit=Number(req.query.limit||100);
   if(!Number.isInteger(limit)||limit<1||limit>10000)return res.status(400).json({error:'Invalid history limit.'});
   const days=Number(req.query.days||30);if(![7,30,90].includes(days))return res.status(400).json({error:'Invalid analytics period.'});
   const data=await read(db,a,limit);return res.json({...data,role:account.role,user:account.username,members:[],alerts:await alerts(db,data,account.username),analytics:await analytics(db,data,days)});
  }
  if(req.method!=='POST')return res.status(405).json({error:'Unsupported method.'});
  const body=req.body;
  if(!body||!permissions[account.role].includes(body.kind))return res.status(403).json({error:'Your role cannot perform this action.'});
  await write(db,a,body);res.json({saved:true});
 });
 app.use(express.static(path.join(dir,'public')));
 app.use((req,res)=>res.status(404).json({error:'Unknown path.'}));
 app.use((e,req,res,next)=>{
  const status=e instanceof Conflict?409:e instanceof Denied?403:e instanceof Invalid||e.status===400?400:e.status===413?413:500;
  res.status(status).json({error:status===500?'Storage unavailable. Please retry.':e.message});
 });
 return app.listen(port,'127.0.0.1');
}
