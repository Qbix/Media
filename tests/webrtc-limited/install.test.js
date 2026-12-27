'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {prepare,install,blob}=require('./install.cjs');
const a=Buffer.from('const a=1;'),b=Buffer.from('const b=2;');
const specs=[{path:'a',sha:blob(a),transform:s=>s+'\n// installed'},{path:'b',sha:blob(b),transform:s=>s+'\n// installed'}];
test('combined installer validates all files before writing, is idempotent, and rejects local changes',()=>{const original=new Map([['a',a],['b',b]]),files=new Map(original),read=p=>files.get(p),orig=p=>original.get(p),write=(p,v)=>files.set(p,v);let plan=prepare(specs,read,orig);assert(plan.every(p=>p.changed));install(plan,write);assert(prepare(specs,read,orig).every(p=>!p.changed));files.set('b',Buffer.from('local changes'));assert.throws(()=>prepare(specs,read,orig),/Local modifications/);assert.equal(files.get('b').toString(),'local changes');});
test('combined installer rolls back earlier writes if the second write fails',()=>{const files=new Map([['a',a],['b',b]]);const plan=prepare(specs,p=>files.get(p),()=>assert.fail('original unnecessary'));assert.throws(()=>install(plan,(p,v)=>{if(p==='b')throw Error('disk error');files.set(p,v);}),/disk error/);assert(files.get('a').equals(a));assert(files.get('b').equals(b));});
