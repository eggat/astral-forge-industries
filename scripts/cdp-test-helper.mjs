export async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((done, reject) => { socket.addEventListener('open', done, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let id = 0; const pending = new Map(), listeners = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { const job = pending.get(message.id); pending.delete(message.id); message.error ? job.reject(message.error) : job.resolve(message.result); }
    else for (const listener of listeners) listener(message);
  });
  return { call: (method, params = {}) => new Promise((resolveResult, reject) => {
    const current = ++id; pending.set(current, { resolve: resolveResult, reject }); socket.send(JSON.stringify({ id: current, method, params }));
  }), listen: (listener) => listeners.push(listener), close: () => socket.close() };
}
