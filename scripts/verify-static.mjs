import {request} from 'playwright'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const baseURL='https://milpitas-after-hours.neighborlyfolio130.chatgpt.site/'
const api=await request.newContext({baseURL})
const files=JSON.parse(readFileSync('../verification/static-files.json'))
const queue=Object.entries(files), checks={}
async function worker(){
  while(queue.length){
    const [file,expected]=queue.shift()
    let res=await api.get(file,{maxRedirects:0,timeout:45000})
    for(let hop=0;hop<3 && [301,302,303,307,308].includes(res.status());hop++){
      const dest=new URL(res.headers().location,res.url())
      console.log(file,res.status(),dest.pathname)
      assert.equal(dest.origin,new URL(baseURL).origin)
      await res.dispose()
      res=await api.get(dest.href,{maxRedirects:0,timeout:45000})
    }
    const body=await res.body()
    const sha=createHash('sha256').update(body).digest('hex')
    const item=checks[file]={path:new URL(res.url()).pathname,http:res.status(),match:sha===expected,sha}
    if (file.endsWith('.html') && !item.match) {
      const html=body.toString()
      const original=readFileSync('dist/'+file,'utf8')
      const position=original.lastIndexOf('</body>')
      const added=html.slice(position,html.length-original.length+position)
      item.hostScript=added.startsWith('<script>(function(){') && added.endsWith('</script>') &&
        added.includes('window.__CF$cv$params') && added.split('</script>').length===2 &&
        html===original.slice(0,position)+added+original.slice(position)
      console.log(file,'original HTML preserved with one Cloudflare script before closing body',item.hostScript)
    }
    if(!item.match && !item.hostScript) console.log(file,item)
    await res.dispose()
  }
}
try{
  await Promise.all([worker(),worker(),worker()])
  writeFileSync('../verification/public/served-files.json',JSON.stringify({baseURL,checks},null,2)+'\n')
  assert.equal(Object.values(checks).length,Object.keys(files).length)
  const failed=Object.entries(checks).filter(([key,o])=>o.http!==200||!(o.match||o.hostScript))
  console.log('Raw SHA-256 matches',Object.values(checks).filter(o=>o.match).length);console.log('Verified including HTML',Object.keys(checks).length-failed.length,'of',Object.keys(files).length)
  assert.deepEqual(failed,[])
} finally { await api.dispose() }
