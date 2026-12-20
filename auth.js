import {scryptSync,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
export function encode(password){
 const salt=randomBytes(16).toString('hex');
 return salt+':'+scryptSync(password,salt,64).toString('hex');
}
function matches(password,saved){
 if(typeof password!=='string'||password.length>128)return false;
 const [salt,value]=saved.split(':');
 return timingSafeEqual(Buffer.from(value,'hex'),scryptSync(password,salt,64));
}
const fingerprint=token=>createHash('sha256').update(token).digest('hex');
export function auth(db){
 db.prepare('CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN (\'manager\',\'staff\',\'worker\')))').bind().run();
 db.prepare('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES accounts(username), expiry INTEGER NOT NULL)').bind().run();
 const failed=new Map();
 const passwordValid=p=>typeof p==='string'&&p.length>=10&&p.length<=128;
 const usernameValid=u=>typeof u==='string'&&/^[a-z0-9_.-]{3,32}$/.test(u);
 const cookie=(res,token,age)=>res.cookie('stockroom_session',token,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',maxAge:age,path:'/'});
 async function current(req){
  const m=(req.headers.cookie||'').match(/(?:^|;\s*)stockroom_session=([a-f0-9]{64})(?:;|$)/);
  if(!m)return null;
  return await db.prepare("SELECT a.username,a.role FROM sessions s JOIN accounts a ON a.username=s.username WHERE s.token=? AND s.expiry>? AND a.status='active'").bind(fingerprint(m[1]),Date.now()).first();
 }
 async function session(res,username){
  const token=randomBytes(32).toString('hex'),expiry=Date.now()+8*3600000;
  await db.prepare('DELETE FROM sessions WHERE expiry<=?').bind(Date.now()).run()
  await db.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(fingerprint(token),username,expiry).run();
  cookie(res,token,8*3600000);
 }
 return {current,
  async info(req,res){res.json({account:await current(req),setup:!(await db.prepare('SELECT username FROM accounts LIMIT 1').bind().first())})},
  async setup(req,res){
   const {username,password}=req.body||{};
   if(!usernameValid(username)||!passwordValid(password))return res.status(400).json({error:'Use a 3–32 character lowercase username and a password of at least 10 characters.'});
   const r=await db.prepare("INSERT INTO accounts(username,password,role) SELECT ?,?,'manager' WHERE NOT EXISTS(SELECT 1 FROM accounts)").bind(username,encode(password)).run();
   if(!r.meta.changes)return res.status(409).json({error:'Manager already configured.'});
   await session(res,username);res.json({saved:true});
  },
  async login(req,res){
   const key=req.ip||'local',n=Date.now(),limit=failed.get(key);
   if(limit&&limit.end>n&&limit.count>=10)return res.status(429).json({error:'Too many attempts. Wait 15 minutes.'});
   const {username,password,role}=req.body||{};
   const user=usernameValid(username)?await db.prepare('SELECT * FROM accounts WHERE username=?').bind(username).first():null;
   if(!user||!matches(password,user.password)){
    failed.set(key,{end:limit?.end>n?limit.end:n+900000,count:limit?.end>n?limit.count+1:1});
    return res.status(401).json({error:'Invalid username or password.'});
   }
   if(user.status!=='active')return res.status(403).json({error:user.status==='pending'?'Waiting for manager approval.':'Account request rejected.'});
   if(role&&role!==user.role)return res.status(403).json({error:'Selected role does not match this account.'});
   failed.delete(key);await session(res,user.username);res.json({saved:true});
  },
  async logout(req,res){
   const m=(req.headers.cookie||'').match(/(?:^|;\s*)stockroom_session=([a-f0-9]{64})(?:;|$)/);
   if(m)await db.prepare('DELETE FROM sessions WHERE token=?').bind(fingerprint(m[1])).run();
   cookie(res,'',0);res.json({saved:true});
  },
  async users(req,res){
   if((await current(req))?.role!=='manager')return res.status(403).json({error:'Manager access required.'});
   res.json(await db.prepare('SELECT username,role,status FROM accounts ORDER BY username').bind().all());
  },
  async signup(req,res){
   const {username,password,role}=req.body||{};
   if(!usernameValid(username)||!passwordValid(password)||!['manager','staff','worker'].includes(role))return res.status(400).json({error:'Use a valid username, password and role.'});
   try{
    const r=await db.prepare("INSERT INTO accounts(username,password,role,status) SELECT ?,?,?,'pending' WHERE EXISTS(SELECT 1 FROM accounts WHERE role='manager' AND status='active')").bind(username,encode(password),role).run();
    if(!r.meta.changes)return res.status(409).json({error:'First set up the initial manager.'});
    res.status(201).json({pending:true});
   }catch(e){if(/unique/i.test(String(e)))return res.status(409).json({error:'Username already exists.'});throw e}
  },
  async review(req,res){
   if((await current(req))?.role!=='manager')return res.status(403).json({error:'Manager access required.'});
   const {username,decision}=req.body||{};
   if(!usernameValid(username)||!['active','rejected'].includes(decision))return res.status(400).json({error:'Invalid decision.'});
   const r=await db.prepare("UPDATE accounts SET status=? WHERE username=? AND status='pending'").bind(decision,username).run();
   if(!r.meta.changes)return res.status(409).json({error:'Request is no longer pending.'});
   res.json({saved:true});
  },
  async create(req,res){
   if((await current(req))?.role!=='manager')return res.status(403).json({error:'Manager access required.'});
   const {username,password,role}=req.body||{};
   if(!usernameValid(username)||!passwordValid(password)||!['staff','worker','manager'].includes(role))return res.status(400).json({error:'Invalid account data.'});
   try{await db.prepare('INSERT INTO accounts(username,password,role) VALUES(?,?,?)').bind(username,encode(password),role).run();res.json({saved:true})}
   catch(e){if(/unique/i.test(String(e)))return res.status(409).json({error:'Username already exists.'});throw e}
  }
 };
}
