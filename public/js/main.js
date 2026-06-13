import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createVehicle, COLORS } from './vehicles.js';
import {
  createHighway, createBuildings, createSign, createStreetLights,
  setupLighting, setupFog, getLaneX,
  HIGHWAY_LENGTH, NUM_LANES,
} from './world.js';

const scene = new THREE.Scene();
setupFog(scene);
setupLighting(scene);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 500);
camera.position.set(28, 22, 55);
camera.lookAt(0, 0, -20);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
document.getElementById('canvas-container').appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.set(0, 2, -20);
controls.maxPolarAngle = Math.PI / 2.1;
controls.update();

createHighway(scene);
createBuildings(scene);
createSign(scene);
createStreetLights(scene);

const activeVehicles = [];
const MAX_VEHICLES = 250;
const VEHICLE_SPEED = 30;

// Vehicle object pool — reuse removed vehicles instead of creating/GCing
const vehiclePool = {};
function getVehicle(protocol) {
  const pool = vehiclePool[protocol];
  if (pool && pool.length > 0) {
    return pool.pop();
  }
  return createVehicle(protocol);
}
function returnVehicle(vehicle) {
  const proto = vehicle.userData.protocol || 'other';
  if (!vehiclePool[proto]) vehiclePool[proto] = [];
  if (vehiclePool[proto].length < 30) {
    vehiclePool[proto].push(vehicle);
  }
}

const stats = {
  packetsInPerSec: 0,
  packetsOutPerSec: 0,
  bytesInPerSec: 0,
  bytesOutPerSec: 0,
  onRoad: 0,
  inCount: 0,
  outCount: 0,
  inBytes: 0,
  outBytes: 0,
  lastReset: performance.now(),
};

const recentPackets = [];
const MAX_RECENT = 15;

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

const PROTOCOL_NAMES = {
  https: 'HTTPS', quic: 'QUIC', http: 'HTTP', dns: 'DNS',
  ssh: 'SSH', tcp_other: 'TCP', udp_other: 'UDP',
  icmp: 'ICMP', arp: 'ARP', other: 'Other',
};

// Throttle spawning — max N vehicles per frame to avoid frame drops on bursts
const spawnQueue = [];
const MAX_SPAWNS_PER_FRAME = 5;

function queueSpawn(packet) {
  spawnQueue.push(packet);
}

function processSpawnQueue() {
  const count = Math.min(spawnQueue.length, MAX_SPAWNS_PER_FRAME);
  for (let i = 0; i < count; i++) {
    spawnVehicle(spawnQueue[i]);
  }
  spawnQueue.splice(0, count);
}

function spawnVehicle(packet) {
  if (activeVehicles.length >= MAX_VEHICLES) {
    const oldest = activeVehicles.shift();
    scene.remove(oldest);
    returnVehicle(oldest);
  }

  const vehicle = getVehicle(packet.protocol);
  const lane = Math.floor(Math.random() * NUM_LANES);
  const x = getLaneX(lane, packet.direction);

  const startZ = packet.direction === 'in'
    ? -HIGHWAY_LENGTH / 2 + 10
    : HIGHWAY_LENGTH / 2 - 10;

  vehicle.position.set(x, 0, startZ);
  vehicle.rotation.y = packet.direction === 'out' ? Math.PI : 0;

  const speedVariation = 0.7 + Math.random() * 0.6;
  vehicle.userData.speed = VEHICLE_SPEED * speedVariation;
  vehicle.userData.direction = packet.direction;
  vehicle.userData.packet = packet;

  scene.add(vehicle);
  activeVehicles.push(vehicle);
}

function updateVehicles(delta) {
  const limit = HIGHWAY_LENGTH / 2 + 20;
  for (let i = activeVehicles.length - 1; i >= 0; i--) {
    const v = activeVehicles[i];
    const dir = v.userData.direction === 'in' ? 1 : -1;
    v.position.z += dir * v.userData.speed * delta;

    if (v.position.z > limit || v.position.z < -limit) {
      scene.remove(v);
      returnVehicle(v);
      activeVehicles.splice(i, 1);
      continue;
    }

    if (v.userData.protocol === 'icmp') {
      const t = performance.now() * 0.005;
      const on = Math.sin(t) > 0;
      if (v.userData.redLight) v.userData.redLight.material.emissiveIntensity = on ? 3 : 0.2;
      if (v.userData.blueLight) v.userData.blueLight.material.emissiveIntensity = on ? 0.2 : 3;
    }
  }
}

function updateStats() {
  const now = performance.now();
  const elapsed = (now - stats.lastReset) / 1000;
  if (elapsed >= 1) {
    stats.packetsInPerSec = Math.round(stats.inCount / elapsed);
    stats.packetsOutPerSec = Math.round(stats.outCount / elapsed);
    stats.bytesInPerSec = Math.round(stats.inBytes / elapsed);
    stats.bytesOutPerSec = Math.round(stats.outBytes / elapsed);
    stats.inCount = 0;
    stats.outCount = 0;
    stats.inBytes = 0;
    stats.outBytes = 0;
    stats.lastReset = now;
  }
  stats.onRoad = activeVehicles.length;
}

// Cache HUD element refs
const hudElements = {};
function getHud(id) {
  if (!hudElements[id]) hudElements[id] = document.getElementById(id);
  return hudElements[id];
}

function updateHUD() {
  getHud('packets-in').textContent = stats.packetsInPerSec;
  getHud('packets-out').textContent = stats.packetsOutPerSec;
  getHud('traffic-in').textContent = formatBytes(stats.bytesInPerSec);
  getHud('traffic-out').textContent = formatBytes(stats.bytesOutPerSec);
  getHud('on-road').textContent = stats.onRoad;
  getHud('on-road-pct').textContent = Math.min(100, Math.round(stats.onRoad / MAX_VEHICLES * 100)) + '%';

  const feed = getHud('traffic-feed');
  if (feed) {
    let html = '';
    for (let i = 0; i < recentPackets.length; i++) {
      const p = recentPackets[i];
      const color = '#' + (COLORS[p.protocol] || 0x888888).toString(16).padStart(6, '0');
      const name = PROTOCOL_NAMES[p.protocol] || 'Other';
      html += `<div class="feed-item"><span class="dot" style="background:${color}"></span><span class="feed-name">${name}</span><span class="feed-size">${formatBytes(p.size)}</span></div>`;
    }
    feed.innerHTML = html;
  }
}

let ws;
let demoMode = false;

function connectWS() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${location.host}`);

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);

    if (data.type === 'init') {
      demoMode = data.demoMode;
      const badge = getHud('mode-badge');
      if (badge) {
        badge.textContent = demoMode ? 'DEMO MODE' : 'LIVE · tcpdump @ any';
        badge.className = demoMode ? 'badge demo' : 'badge live';
      }
      return;
    }

    if (data.direction === 'in') {
      stats.inCount++;
      stats.inBytes += data.size || 0;
    } else {
      stats.outCount++;
      stats.outBytes += data.size || 0;
    }

    recentPackets.unshift(data);
    if (recentPackets.length > MAX_RECENT) recentPackets.pop();

    queueSpawn(data);
  };

  ws.onclose = () => setTimeout(connectWS, 2000);
  ws.onerror = () => ws.close();
}

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

renderer.domElement.addEventListener('click', (event) => {
  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObjects(activeVehicles, true);

  const tooltip = getHud('vehicle-tooltip');
  if (!tooltip) return;

  for (const hit of intersects) {
    let obj = hit.object;
    while (obj.parent && !obj.userData.vehicleType) obj = obj.parent;
    if (obj.userData.vehicleType) {
      const pkt = obj.userData.packet || {};
      tooltip.innerHTML = `
        <strong>${obj.userData.vehicleType}</strong> (${PROTOCOL_NAMES[obj.userData.protocol] || 'Unknown'})<br>
        Size: ${formatBytes(pkt.size || 0)}<br>
        ${pkt.src ? `Src: ${pkt.src}` : ''}<br>
        ${pkt.dst ? `Dst: ${pkt.dst}` : ''}
      `;
      tooltip.style.display = 'block';
      tooltip.style.left = event.clientX + 10 + 'px';
      tooltip.style.top = event.clientY + 10 + 'px';
      return;
    }
  }

  tooltip.style.display = 'none';
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
let hudTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.1);

  processSpawnQueue();
  controls.update();
  updateVehicles(delta);
  updateStats();

  hudTimer += delta;
  if (hudTimer > 0.3) {
    updateHUD();
    hudTimer = 0;
  }

  renderer.render(scene, camera);
}

connectWS();
animate();
