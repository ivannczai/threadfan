import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'

const meta = (id,parent) => JSON.stringify({type:'session_meta',payload:{
  id,cwd:'SECRET',source:parent ? {subagent:{thread_spawn:{parent_thread_id:parent}}} : 'cli'
}})
function check(t,lines,...flags) {
  const dir=mkdtempSync(join(tmpdir(),'threadfan-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  lines.forEach((line,i)=>writeFileSync(join(dir,i+'.jsonl'),line))
  const r=spawnSync(process.execPath,['cli.js',dir,...flags],{encoding:'utf8'})
  assert.doesNotMatch(r.stdout+r.stderr,/SECRET/)
  return r
}
const sample=[meta('root'),meta('a','root'),meta('b','root'),meta('c','a')]
test('deduplicates files and ignores copied history', t=>{
  const r=check(t,[...sample,meta('a','root'),meta('b','root')+'\n'+meta('x')],'--json','--max-agents','3')
  assert.equal(r.status,0)
  const [tree]=JSON.parse(r.stdout)
  assert.deepEqual([tree.agents,tree.depth,tree.peak],[3,2,2])
})
test('checks total descendants per root', t=>{
  const r=check(t,[...sample,meta('other')],'--max-agents','2')
  assert.equal(r.status,2)
  assert.match(r.stdout,/OVER/)
})
test('missing parent groups siblings and marks incomplete',t=>{
  const r=check(t,sample.slice(1),'--json')
  assert.equal(r.status,1)
  assert.equal(JSON.parse(r.stdout)[0].agents,3)
})
function rejected(r) {
  assert.equal(r.status,1)
  assert.match(r.stderr,/Check options/)
}
test('rejects cycles',t=>rejected(check(t,[meta('x','y'),meta('y','x')])))
test('flags damaged files',t=>{
  const r=check(t,[...sample,'{SECRET'])
  assert.equal(r.status,1)
  assert.match(r.stdout,/INCOMPLETE/)
})
test('rejects invalid limits',t=>rejected(check(t,sample,'--max-agents','-1')))
test('fails on empty scan',t=>rejected(check(t,[])))
test('rejects conflicting metadata',t=>rejected(check(t,[...sample,meta('a','b')])))
test('allows independent roots with a zero budget',t=>{
  const r=check(t,[meta('one'),meta('two')],'--max-agents','0','--json')
  assert.equal(r.status,0)
  assert.equal(JSON.parse(r.stdout).length,2)
})
test('scopes report to a tree',t=>{
  const r=check(t,sample,'--root','a','--json')
  assert.equal(r.status,0)
  assert.equal(JSON.parse(r.stdout)[0].agents,1)
})
test('summary omits identifiers and preserves limits',t=>{
  const r=check(t,[...sample,meta('SECRET')],'--summary','--json','--max-agents','2')
  assert.equal(r.status,2)
  assert.deepEqual(JSON.parse(r.stdout),{
    trees:2,agents:3,maxAgents:3,maxDepth:2,maxDirect:2,overLimit:1,incomplete:0,skipped:0
  })
})
test('discovers rollouts across nested date directories and ignores other files',t=>{
  const dir=mkdtempSync(join(tmpdir(),'threadfan-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const first=join(dir,'2026','12','13')
  const second=join(dir,'2026','12','14')
  mkdirSync(first,{recursive:true})
  mkdirSync(second,{recursive:true})
  writeFileSync(join(first,'rollout-root.jsonl'),meta('root'))
  writeFileSync(join(second,'rollout-child.jsonl'),meta('child','root'))
  writeFileSync(join(second,'notes.txt'),'not JSONL')
  const r=spawnSync(process.execPath,['cli.js',dir,'--summary','--json'],{encoding:'utf8'})
  assert.equal(r.status,0)
  assert.equal(r.stderr,'')
  assert.deepEqual(JSON.parse(r.stdout),{
    trees:1,agents:1,maxAgents:1,maxDepth:1,maxDirect:1,overLimit:0,incomplete:0,skipped:0
  })
})
test('text summary excludes IDs for incomplete reports',t=>{
  const r=check(t,[meta('SECRET','missing'),'bad'],'--summary')
  assert.equal(r.status,1)
  assert.match(r.stdout,/incomplete=1/)
  assert.match(r.stdout,/skipped=1/)
})
test('bundled demo works outside the checkout',()=>{
  const r=spawnSync(process.execPath,[join(process.cwd(),'cli.js'),'--demo','--summary','--json'],{cwd:tmpdir(),encoding:'utf8'})
  assert.equal(r.status,0)
  assert.equal(JSON.parse(r.stdout).agents,4)
})
test('demo rejects explicit directories',t=>rejected(check(t,sample,'--demo')))
test('offline dashboard redacts IDs and never overwrites files',t=>{
  const dir=mkdtempSync(join(tmpdir(),'report-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'tree.html')
  const r=check(t,[...sample,meta('SECRET','b')],'--html',path,'--max-agents','3')
  assert.equal(r.status,2)
  const html=readFileSync(path,'utf8')
  assert.doesNotMatch(html,/SECRET|https?:\/\//)
  assert.match(html,/"parents":\[-1,0,0,1,2\]/)
  assert.equal(check(t,sample,'--html',path).status,1)
  assert.equal(readFileSync(path,'utf8'),html)
})
test('report indicates missing parents and skipped files',t=>{
  const dir=mkdtempSync(join(tmpdir(),'report-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'tree.html')
  const r=check(t,[meta('x','y'),'bad'],'--html',path)
  assert.equal(r.status,1)
  const html=readFileSync(path,'utf8')
  assert.match(html,/"missing":true/)
  assert.match(html,/"skipped":1/)
})
