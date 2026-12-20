// Minimal D1-shaped binding for running the same SQL against local SQLite.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
export function openDB(path=':memory:'){
 const sql=new DatabaseSync(path)
 sql.exec('PRAGMA busy_timeout=3000;PRAGMA journal_mode=WAL')
 if(!sql.prepare("SELECT name FROM sqlite_master WHERE name='entries'").get())
   sql.exec(readFileSync(new URL('./0000_wild_loners.sql',import.meta.url),'utf8'))
 sql.exec("CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('manager','staff','worker')),status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','rejected')))")
 if(!sql.prepare("PRAGMA table_info(accounts)").all().some(c=>c.name==='status'))sql.exec("ALTER TABLE accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','rejected'))")
 sql.exec("CREATE TABLE IF NOT EXISTS alert_reads (room TEXT NOT NULL,username TEXT NOT NULL,sku TEXT NOT NULL,revision INTEGER NOT NULL,PRIMARY KEY(room,username,sku))")
 return {close:()=>sql.close(),prepare(query){
  const stmt=sql.prepare(query)
  return {bind(...args){return {
   first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)}),
   run:async()=>({meta:stmt.run(...args)})
  }}}
 }}
}
