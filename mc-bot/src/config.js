require('dotenv').config();
const net = require('net');

function testPort(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

// Tenta primeiro localhost (bot rodando no mesmo Termux/celular do server).
// Se não conseguir, cai pro IP do Tailscale (ex: bot rodando no PC, servidor no celular).
async function resolveHost() {
  const port = Number(process.env.MC_PORT || 25565);
  const local = process.env.MC_HOST_LOCAL || '127.0.0.1';
  const tailscale = process.env.MC_HOST_TAILSCALE;

  const localOk = await testPort(local, port);
  if (localOk) {
    return { host: local, port, via: 'local' };
  }

  if (tailscale) {
    const tsOk = await testPort(tailscale, port);
    if (tsOk) {
      return { host: tailscale, port, via: 'tailscale' };
    }
  }

  // devolve o local mesmo assim — deixa o mineflayer tentar e dar o erro real
  return { host: local, port, via: 'fallback' };
}

function getConfig() {
  return {
    version: process.env.MC_VERSION && process.env.MC_VERSION !== 'auto' ? process.env.MC_VERSION : false,
    username: process.env.MC_BOT_USERNAME || 'Ley',
    auth: (process.env.MC_AUTH || 'offline').toLowerCase() === 'microsoft' ? 'microsoft' : 'offline',
    owners: (process.env.MC_OWNERS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  };
}

module.exports = { resolveHost, getConfig };
