// Explicit, local-only opening balance import. No accounts, prices or orders copied.
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {openDB} from './db/database.js'
import {user} from './server.mjs'
import {access,read,write} from './app/ledger.js'
if(!process.argv[2])throw new Error('Pass the path to a separate backup copy of the original database.')
const old=new DatabaseSync(process.argv[2],{readOnly:true})
const columns=old.prepare('PRAGMA table_info(products)').all().map(c=>c.name)
const oldItems=old.prepare('SELECT name,sku,quantity,min_threshold FROM products'+(columns.includes('is_active')?' WHERE is_active=1':'')).all()
old.close()
const db=openDB(fileURLToPath(new URL('./stockroom.sqlite',import.meta.url)))
const actor=await access(db,user,'mine')
const used=new Set((await read(db,actor,10)).items.map(p=>p.sku))
let added=0,skipped=0
for(const [i,item] of oldItems.entries()){
 const sku=String(item.sku||'').trim().toUpperCase()
 const min=Number(item.min_threshold??0)
 if(used.has(sku)){skipped++;continue}
 try{
  await write(db,actor,{op:crypto.randomUUID(),kind:'Add',version:0,sku,name:item.name,bin:'UNASSIGNED',min,target:Math.max(1,min*2),qty:item.quantity,critical:false})
  added++;used.add(sku)
 }catch(e){if(e.constructor.name!=='Invalid')throw e;skipped++;console.warn('Skipped input row '+(i+1)+': '+e.message)}
}
db.close()
console.log(added+' parts added, '+skipped+' skipped. Verify every opening balance, target, bin and critical flag before use.')
