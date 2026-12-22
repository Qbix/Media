const http=require('http'),fs=require('fs'),path=require('path'), Module=require('module');
const root=path.resolve(__dirname,'../..');
const server=http.createServer((req,res)=>{let p=req.url.split('?')[0]; if(p==='/')p='/tests/webrtc-mesh/mesh.html'; const f=path.resolve(root,'.'+p.replace(/^\/Media\//,'/')); if(!f.startsWith(root+'/')||!fs.existsSync(f)){res.writeHead(404);return res.end()} res.setHeader('Content-Type',p.endsWith('.js')?'application/javascript':'text/html');fs.createReadStream(f).pipe(res);});
const io=new (require('socket.io').Server)(server);const access={fields:{publisherId:'test'},post:(id,m,cb)=>cb(),leave:(x,cb)=>cb(),getAttribute:k=>null,getAllPermissions:()=>['mic','camera','screen'],testAdminLevel:()=>true,get:()=>40,setAttribute:()=>{},save:()=>{}};
const Q={Config:{get:(_,v)=>v},plugins:{Media:{WebRTC:{}},Streams:{fetchOne:(u,p,n,cb)=>cb(null,access),Access:{SELECT:()=>({where(){return this},limit(){return this},execute(cb){cb(null,[])}})},close(){}}}};
const load=Module._load;Module._load=function(name,...args){return name==='Q'?Q:load.call(this,name,...args)};
const signaling=require('../../classes/Media/WebRTC/signaling.js');Module._load=load;
io.of('/webrtc').on('connection',s=>signaling(s,io));server.listen(8091,'127.0.0.1',()=>console.log('fixture on 8091'));
