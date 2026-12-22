'use strict';
// Observe completed allocator transactions, never alter their return values or errors.
const observers = new WeakMap();
const instrumented = new WeakSet();
function mark(room) { if (room) instrumented.add(room); }
function isInstrumented(room) { return !!room && instrumented.has(room); }
function subscribe(room, fn) {
    let set = observers.get(room);
    if (!set) observers.set(room, set = new Set());
    set.add(fn);
    return () => { set.delete(fn); if (!set.size) observers.delete(room); };
}
function changed(room) {
    if (!room) return;
    for (const fn of [...(observers.get(room) || [])]) {
        try { fn(); } catch (_) { /* diagnostics cannot break allocator */ }
    }
}
const wrappers = new WeakMap();
function wrap(socket, fn) {
    let map=wrappers.get(socket); if(!map) wrappers.set(socket,map=new WeakMap());
    if(map.has(fn)) return map.get(fn);
    const wrapped = function (...args) {
        try { return fn.apply(this, args); }
        finally { changed(socket.webrtcRoom); }
    };
    map.set(fn,wrapped); return wrapped;
}
module.exports = {mark, isInstrumented, subscribe, changed, wrap};
