// Only the static application is served. No simulation runs in Node.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join,extname} from 'node:path'
import {spawn} from 'node:child_process'

const options=new Set(process.argv.slice(2))
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.wgsl':'text/plain','.svg':'image/svg+xml'}
const site=createServer(async(req,res)=>{
  const page=req.url.split('?')[0]
  const path=page==='/'?'/index.html':page
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-store')
  if(req.headers.host!=='127.0.0.1:'+site.address().port){
    res.writeHead(403).end()
    return
  }
  if(req.method!=='GET'&&req.method!=='HEAD'){
    res.writeHead(405,{Allow:'GET, HEAD'}).end()
    return
  }
  if(path!=='/index.html'&&!/^\/src\/[a-z0-9-]+\.(?:js|css|wgsl|svg)$/.test(path)){
    res.writeHead(404).end()
    return
  }
  try{
    const body=await readFile(new URL('.'+path,import.meta.url))
    res.writeHead(200,{'Content-Type':types[extname(path)]+'; charset=utf-8','Content-Length':body.length})
    res.end(req.method==='HEAD'?undefined:body)
  }catch{
    res.writeHead(404).end()
  }
})
site.on('error',err=>{console.error('无法启动本地服务。',err.message);process.exitCode=1})
site.listen(0,'127.0.0.1',()=>{
  const link='http://127.0.0.1:'+site.address().port+'/index.html'
  console.log('JellyTank    '+link)
  console.log('请在使用期间保留此窗口。结束时可关闭窗口或按 Ctrl+C。')
  if(options.has('--no-open'))return
  const roots=[process.env.ProgramFiles,process.env.LOCALAPPDATA,process.env['ProgramFiles(x86)']]
  const chrome=roots.filter(Boolean).map(x=>join(x,'Google','Chrome','Application','chrome.exe')).find(existsSync)
  const target=link+(options.has('--tank')?'#tank':'#jelly')
  const browser=spawn(chrome||'chrome.exe',['--new-window',target],{detached:true,stdio:'ignore'})
  browser.on('error',()=>console.warn('没有找到 Google Chrome，请在 Chrome 中打开 '+target))
  browser.unref()
})
