import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
const root=resolve('work/review-preview')
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.json':'application/json','.wasm':'application/wasm'}
createServer(async(req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
    const file=resolve(root,'.'+path+(path.endsWith('/')?'index.html':extname(path)?'':'/index.html'))
    if(!file.startsWith(root+sep))throw Error()
    const check=path==='/check.html'
    const body=await readFile(check?'tests/layout-check.html':file)
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src 'self'; form-action 'none'")
    res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream')
    res.end(body)
  }catch{res.writeHead(404);res.end()}
}).listen(43829,'127.0.0.1',()=>console.log('http://127.0.0.1:43829/check.html'))
