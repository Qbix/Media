'use strict';
// Explicit development-room admission; lock mode before asynchronous allocation.
const namespaces=new WeakMap();
function forNamespace(ns){
    if(namespaces.has(ns))return namespaces.get(ns);
    const rooms=new Map();
    const api={rooms,
    // the topology of a room that is in progress, or null if nobody is in it
    mode(room){const entry=rooms.get(room);return entry?entry.mode:null;},
    claim(room,sid,mode){
        let entry=rooms.get(room);
        if(entry&&entry.mode!==mode)return false;
        if(!entry)rooms.set(room,entry={mode,members:new Set()});
        if(mode==='limited'&&entry.members.size>=20&&!entry.members.has(sid))return false;
        entry.members.add(sid);return true;
    },release(room,sid){const e=rooms.get(room);if(e){e.members.delete(sid);if(!e.members.size)rooms.delete(room);}}};
    namespaces.set(ns,api);return api;
}
module.exports={forNamespace};
