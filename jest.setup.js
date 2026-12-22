// Removed from jsdom environments in Jest 28, still used by existing tests
global.setImmediate = global.setImmediate || ((callback, ...args) => setTimeout(callback, 0, ...args));
