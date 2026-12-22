// jsdom no longer exposes setImmediate; the existing tests use it to flush promises.
const { setImmediate: nodeSetImmediate } = require('timers');

if (typeof global.setImmediate === 'undefined') {
    global.setImmediate = nodeSetImmediate;
}
