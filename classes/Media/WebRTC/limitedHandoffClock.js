'use strict';
// Preserve the native timer handle and callback semantics. Do not inspect Node
// private Timeout fields or infer deadlines from client countdown messages.
const deadlines = new WeakMap();
function schedule(callback, delay, ...args) {
    const started = Date.now();
    const timer = setTimeout(callback, delay, ...args);
    // Match Node's documented normalization for out-of-range delays.
    const n = Number(delay);
    const ms = Number.isFinite(n) && n >= 1 && n <= 2147483647 ? Math.trunc(n) : 1;
    deadlines.set(timer, started + ms);
    return timer;
}
function deadline(timer) { return timer && deadlines.get(timer); }
module.exports = {schedule, deadline};
