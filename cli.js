#!/usr/bin/env node
import {openSync,closeSync,readSync,readdirSync,lstatSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {parseArgs} from 'node:util'

const usage = 'threadfan (DIRECTORY | --demo) [--root ID] [--max-agents N] [--summary] [--json] [--html FILE]'
const valid = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)

function* files(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const path = join(dir,entry.name)
    if (entry.isDirectory()) yield* files(path)
    if (entry.isFile() && entry.name.endsWith('.jsonl')) yield path
  }
}

// Only the first line is authoritative. Cap memory even on damaged logs.
function metadata(path) {
  const fd = openSync(path,'r')
  try {
    const chunks = []
    for (let i=0; i<256; i++) {
      const buf = Buffer.alloc(8192)
      const n = readSync(fd,buf)
      const end = buf.subarray(0,n).indexOf(10)
      chunks.push(buf.subarray(0,end<0?n:end))
      if (end>=0 || n===0) {
        const {type,payload} = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        const spawn = payload.source?.subagent?.thread_spawn
        const parent = spawn?.parent_thread_id
        if (type!=='session_meta' || !valid(payload.id) || (spawn!==undefined && !valid(parent))) throw Error()
        return [payload.id,parent]
      }
    }
    throw Error()
  } finally { closeSync(fd) }
}

function summarize(rows,skipped) {
  const stats = {trees:rows.length,agents:0,maxAgents:0,maxDepth:0,maxDirect:0,overLimit:0,incomplete:0,skipped}
  for (const row of rows) {
    stats.agents += row.agents
    stats.maxAgents = Math.max(stats.maxAgents,row.agents)
    stats.maxDepth = Math.max(stats.maxDepth,row.depth)
    stats.maxDirect = Math.max(stats.maxDirect,row.peak)
    stats.overLimit += Number(row.over)
    stats.incomplete += Number(row.incomplete)
  }
  return stats
}

function writeDashboard(path,rows,parents,skipped,limit,demo) {
  const trees = rows.map(({root,depth,peak,nodes})=>{
    const index = new Map(nodes.map(({id},i)=>[id,i]))
    return {depth,peak,missing:!parents.has(root),parents:nodes.map(n=>index.get(n.parent) ?? -1)}
  })
  const data = JSON.stringify({trees,skipped,limit:Number(limit),demo:!!demo})
  const template = readFileSync(join(import.meta.dirname,'dashboard.html'),'utf8')
  writeFileSync(path,template.replace('/*REPORT*/',data),{flag:'wx',mode:0o600})
}

function main() {
  const {values,positionals} = parseArgs({allowPositionals:true,options:{
    root:{type:'string'},json:{type:'boolean'},help:{type:'boolean'},'max-agents':{type:'string'},
    summary:{type:'boolean'},demo:{type:'boolean'},html:{type:'string'}
  }})
  if (values.help) return console.log(`${usage}

Exit codes:
  0  All reported trees are complete and within the limit.
  1  Invalid input, incomplete report, or output error (even if over budget).
  2  Complete report with a tree over the agent limit.

Try: threadfan --demo --summary`)
  const dir = values.demo ? join(import.meta.dirname,'demo') : positionals[0]
  const limit = values['max-agents']
  if (positionals.length!==(values.demo ? 0 : 1) || !lstatSync(dir).isDirectory() ||
      (limit!==undefined && (!/^\d+$/.test(limit) || !Number.isSafeInteger(Number(limit))))) throw Error()

  const parents = new Map()
  let skipped = 0
  for (const path of files(dir)) {
    let pair
    try { pair = metadata(path) } catch { skipped++; continue }
    const [id,parent] = pair
    if (parents.has(id) && parents.get(id)!==parent) throw Error()
    parents.set(id,parent)
  }
  if (!parents.size) throw Error()
  const children = new Map()
  const roots = new Set()
  for (const [id,parent] of parents) {
    if (!parent) roots.add(id)
    else {
      if (!parents.has(parent)) roots.add(parent)
      if (!children.has(parent)) children.set(parent,[])
      children.get(parent).push(id)
    }
  }

  function report(root) {
    const nodes = [{id:root,depth:0}]
    let peak = 0
    for (const node of nodes) {
      const ids = children.get(node.id) ?? []
      peak = Math.max(peak,ids.length)
      for (const id of ids.sort()) nodes.push({id,parent:node.id,depth:node.depth+1})
    }
    const agents = nodes.length-1
    const incomplete = !!skipped || !parents.has(root)
    return {root,agents,depth:nodes.at(-1).depth,peak,incomplete,over:agents>Number(limit),nodes}
  }

  // Each node has at most one parent. A cycle cannot be reached from a root.
  let rows = Array.from(roots,report)
  const visited = rows.reduce((n,r)=>n+r.agents+Number(parents.has(r.root)),0)
  if (visited!==parents.size) throw Error()
  if (values.root!==undefined) {
    if (!parents.has(values.root) && !roots.has(values.root)) throw Error()
    rows = [report(values.root)]
  }
  rows.sort((a,b)=>b.agents-a.agents || a.root.localeCompare(b.root))
  if (skipped) console.error('Skipped JSONL files:',skipped)
  if (values.html!==undefined) {
    try { writeDashboard(values.html,rows,parents,skipped,limit,values.demo) }
    catch { console.error('Cannot create dashboard. Choose a new writable file.'); process.exitCode=1; return }
  }
  if (values.summary) {
    const stats = summarize(rows,skipped)
    console.log(values.json ? JSON.stringify(stats) :
      Object.entries(stats).map(([key,n])=>key+'='+n).join(' '))
  } else if (values.json) console.log(JSON.stringify(rows))
  else if (values.html) console.log('Dashboard created.')
  else for (const r of rows) {
    console.log(r.root,'| agents',r.agents,'| depth',r.depth,'| max direct',r.peak,
      r.over?'OVER':'',r.incomplete?'INCOMPLETE':'')
    for (const n of r.nodes.slice(1)) console.log('  ',n.parent,'->',n.id)
  }
  process.exitCode = rows.some(r=>r.incomplete) ? 1 : rows.some(r=>r.over) ? 2 : 0
}
try { main() } catch {
  console.error('Check options and directory. Expected readable session metadata with consistent IDs and no cycles.\n'+usage)
  process.exitCode = 1
}
