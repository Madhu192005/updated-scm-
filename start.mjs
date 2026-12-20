import {serve} from './server.mjs'
import {openDB} from './db/database.js'
import {fileURLToPath} from 'node:url'
const db=openDB(fileURLToPath(new URL('./stockroom.sqlite',import.meta.url)))
serve(db).on('listening',()=>console.log('Open http://127.0.0.1:3186 in your browser. Press Ctrl+C to stop.'))
