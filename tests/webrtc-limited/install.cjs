'use strict';
// Verify all pinned source files before modifying either. No network access.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const ref='a7c7abdff0adcf2c1ef6ce379b165bc6e01ae9ef';
const webcast=require('./instrument-webcast.cjs');
const specs=[
 {path:'classes/Media/WebRTC/limitsManager.js',sha:'80d6628e2b7a04e95621ed4efb1e8daae3d96588',transform:s=>require('./instrument-allocator.cjs').transform(s,true)},
 {path:'web/js/tools/webrtc/video.js',sha:'7e3ac6dc0ca69fd298759e96a0191a4e83eb7bb3',transform:s=>require('./instrument-screen-controls.cjs').transform(s)},
 {path:'classes/Media/WebRTC/WebcastServer.js',sha:'39c1bfba7da7be7564a10e9711b4ec038012a2ef',transform:webcast.server},
 {path:'web/js/tools/webrtc/broadcast.js',sha:'c03f84384ebdd02ee7cabb934f70bc104bdd6592',transform:webcast.client},
 {path:'web/js/tools/webrtc/livestream.js',sha:'f3e52a9fa7e441381f0a51e86c63d48716147096',transform:webcast.loader},
 {path:'web/js/tools/webrtc/livestreamingEditor/PeerToPeerStreaming.js',sha:'bfa5c55e022f5d1d05dfd27a31c5a51eefc8779b',transform:webcast.loader}
];
const blob=b=>crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
function prepare(specs,read,original){return specs.map(spec=>{const current=read(spec.path);let source=current;if(blob(source)!==spec.sha)source=original(spec.path);
 if(blob(source)!==spec.sha)throw Error('Unverified original: '+spec.path);
 const output=Buffer.from(spec.transform(source.toString('utf8')));new vm.Script(output.toString('utf8'),{filename:spec.path});
 if(!current.equals(source)&&!current.equals(output))throw Error('Local modifications; refusing to overwrite '+spec.path);
 return {...spec,current,output,changed:!current.equals(output)};});}
function install(prepared,write){const done=[];try{for(const p of prepared)if(p.changed){write(p.path,p.output);done.push(p);}}catch(err){for(const p of done.reverse())write(p.path,p.current);throw err;}}
if(require.main===module){try{
 const prepared=prepare(specs,p=>fs.readFileSync(path.join(root,p)),p=>execFileSync('git',['show',ref+':'+p],{cwd:root,maxBuffer:2*1024*1024}));
 if(!process.argv.includes('--check'))install(prepared,(p,b)=>{const dest=path.join(root,p),temp=dest+'.limited-install-'+process.pid;try{fs.writeFileSync(temp,b,{mode:fs.statSync(dest).mode});fs.renameSync(temp,dest);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}});
 for(const p of prepared)console.log((p.changed?(process.argv.includes('--check')?'Ready: ':'Installed: '):'Already installed: ')+p.path);
 }catch(e){console.error('Installation stopped:',e.message);process.exitCode=1;}}
module.exports={prepare,install,blob};
