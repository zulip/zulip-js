function fetch(...args) {
  if (typeof globalThis.fetch !== 'function') {
    throw new Error('Global fetch is not available in this environment.');
  }
  return globalThis.fetch(...args);
}

function FormData(...args) {
  if (typeof globalThis.FormData !== 'function') {
    throw new Error('Global FormData is not available in this environment.');
  }
  return new globalThis.FormData(...args);
}

module.exports = {
  fetch,
  FormData,
};
