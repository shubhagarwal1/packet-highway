const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const { spawn, execSync } = require('child_process');
const os = require('os');
const path = require('path');

const PORT = 8339;
const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const localIPs = new Set();
for (const ifaces of Object.values(os.networkInterfaces())) {
  for (const iface of ifaces) {
    localIPs.add(iface.address);
  }
}

const PROTOCOL_MAP = {
  443: { tcp: 'https', udp: 'quic' },
  80:  { tcp: 'http', udp: 'http' },
  53:  { tcp: 'dns', udp: 'dns' },
  22:  { tcp: 'ssh', udp: 'ssh' },
  8080: { tcp: 'http', udp: 'http' },
  8443: { tcp: 'https', udp: 'https' },
};

function classifyPacket(proto, srcPort, dstPort) {
  const sport = parseInt(srcPort, 10);
  const dport = parseInt(dstPort, 10);

  if (proto === 'icmp') return 'icmp';
  if (proto === 'arp') return 'arp';

  const p = proto === 'udp' ? 'udp' : 'tcp';

  for (const port of [dport, sport]) {
    if (PROTOCOL_MAP[port] && PROTOCOL_MAP[port][p]) {
      return PROTOCOL_MAP[port][p];
    }
  }

  return p === 'udp' ? 'udp_other' : 'tcp_other';
}

function broadcast(data) {
  const msg = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(msg);
  }
}

function parseTcpdumpLine(line) {
  line = line.trim();
  if (!line) return null;

  if (line.startsWith('ARP')) {
    const sizeMatch = line.match(/length\s+(\d+)/);
    return {
      protocol: 'arp',
      size: sizeMatch ? parseInt(sizeMatch[1], 10) : 28,
      direction: 'in',
      src: 'broadcast',
      dst: 'broadcast',
    };
  }

  // IP 10.0.0.1.443 > 10.0.0.2.54321: tcp 1460
  // IP 10.0.0.1.443 > 10.0.0.2.54321: UDP, length 1200
  const ipMatch = line.match(
    /IP6?\s+(\S+?)\.(\d+)\s+>\s+(\S+?)\.(\d+):\s+(\S+?)[\s,].*?(?:length\s+)?(\d+)?/i
  );
  if (!ipMatch) {
    const icmpMatch = line.match(/IP6?\s+(\S+)\s+>\s+(\S+):\s+ICMP/i);
    if (icmpMatch) {
      const srcIp = icmpMatch[1];
      const direction = localIPs.has(srcIp) ? 'out' : 'in';
      return { protocol: 'icmp', size: 64, direction, src: srcIp, dst: icmpMatch[2] };
    }
    return null;
  }

  const [, srcIp, srcPort, dstIp, dstPort, protoRaw, sizeStr] = ipMatch;
  const proto = protoRaw.toLowerCase();
  const size = sizeStr ? parseInt(sizeStr, 10) : 66;
  const direction = localIPs.has(srcIp) ? 'out' : 'in';
  const protocol = classifyPacket(proto, srcPort, dstPort);

  return { protocol, size, direction, src: `${srcIp}:${srcPort}`, dst: `${dstIp}:${dstPort}` };
}

let demoMode = false;

function startCapture() {
  let proc;
  try {
    proc = spawn('tcpdump', ['-i', 'any', '-l', '-n', '-t', '-q', '--immediate-mode'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e) {
    console.log('[!] tcpdump not available, starting demo mode');
    startDemoMode();
    return;
  }

  let buffer = '';
  proc.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const pkt = parseTcpdumpLine(line);
      if (pkt) broadcast(pkt);
    }
  });

  proc.stderr.on('data', (chunk) => {
    const msg = chunk.toString();
    if (msg.includes('permission denied') || msg.includes('Operation not permitted') || msg.includes('You don\'t have permission')) {
      console.log('[!] No permission for packet capture — starting demo mode');
      console.log('    Run with: sudo node server.js');
      proc.kill();
      startDemoMode();
    }
  });

  proc.on('error', () => {
    console.log('[!] tcpdump failed, starting demo mode');
    startDemoMode();
  });

  proc.on('exit', (code) => {
    if (code && !demoMode) {
      console.log(`[!] tcpdump exited with code ${code}, starting demo mode`);
      startDemoMode();
    }
  });

  console.log('[*] Live capture started (tcpdump @ any)');
}

function startDemoMode() {
  if (demoMode) return;
  demoMode = true;
  console.log('[*] Demo mode active — generating synthetic traffic');

  const protocols = [
    { protocol: 'https', weight: 40 },
    { protocol: 'tcp_other', weight: 20 },
    { protocol: 'dns', weight: 10 },
    { protocol: 'quic', weight: 8 },
    { protocol: 'http', weight: 5 },
    { protocol: 'udp_other', weight: 5 },
    { protocol: 'ssh', weight: 4 },
    { protocol: 'icmp', weight: 3 },
    { protocol: 'arp', weight: 3 },
    { protocol: 'other', weight: 2 },
  ];

  const totalWeight = protocols.reduce((s, p) => s + p.weight, 0);

  function emitPacket() {
    let r = Math.random() * totalWeight;
    let protocol = 'other';
    for (const p of protocols) {
      r -= p.weight;
      if (r <= 0) { protocol = p.protocol; break; }
    }

    const sizes = {
      https: [66, 200, 500, 1460, 2920],
      quic: [66, 200, 1200, 1350],
      http: [66, 200, 800, 1460],
      dns: [40, 60, 80, 120, 256],
      ssh: [66, 100, 200, 400],
      tcp_other: [66, 200, 500, 1000],
      udp_other: [66, 200, 500],
      icmp: [64, 84],
      arp: [28, 42],
      other: [66, 200],
    };

    const sizePool = sizes[protocol] || sizes.other;
    const size = sizePool[Math.floor(Math.random() * sizePool.length)];
    const direction = Math.random() < 0.5 ? 'in' : 'out';

    broadcast({ protocol, size, direction, src: '10.0.0.1', dst: '10.0.0.2' });

    const delay = 30 + Math.random() * 150;
    setTimeout(emitPacket, delay);
  }

  emitPacket();
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'init', demoMode }));
});

server.listen(PORT, () => {
  console.log(`\n  ╔══════════════════════════════════════╗`);
  console.log(`  ║        P A C K E T  H I G H W A Y   ║`);
  console.log(`  ╠══════════════════════════════════════╣`);
  console.log(`  ║  http://localhost:${PORT}              ║`);
  console.log(`  ╚══════════════════════════════════════╝\n`);
  startCapture();
});
