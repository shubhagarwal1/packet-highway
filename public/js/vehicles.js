import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const COLORS = {
  https:     0x4488ff,
  quic:      0xff3344,
  http:      0xcc8844,
  dns:       0xffaa22,
  ssh:       0x44cc66,
  tcp_other: 0x44cccc,
  udp_other: 0xcc44cc,
  icmp:      0xddaaaa,
  arp:       0x667788,
  other:     0x888888,
};

// Shared materials — created once, reused across all vehicles
const sharedMats = {
  wheel: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x223355, emissive: 0x223355, emissiveIntensity: 0.3, roughness: 0.3 }),
  headlight: new THREE.MeshStandardMaterial({ color: 0xffffcc, emissive: 0xffffcc, emissiveIntensity: 2, roughness: 0.3 }),
  taillight: new THREE.MeshStandardMaterial({ color: 0xff2200, emissive: 0xff2200, emissiveIntensity: 2, roughness: 0.3 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.6, metalness: 0.5 }),
  taxiSign: new THREE.MeshStandardMaterial({ color: 0xffee44, emissive: 0xffee44, emissiveIntensity: 1.5 }),
  redFlash: new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 3 }),
  blueFlash: new THREE.MeshStandardMaterial({ color: 0x0044ff, emissive: 0x0044ff, emissiveIntensity: 3 }),
};

// Cache body materials per protocol color
const bodyMatCache = {};
function bodyMat(protocol) {
  if (!bodyMatCache[protocol]) {
    const c = COLORS[protocol] || COLORS.other;
    bodyMatCache[protocol] = new THREE.MeshStandardMaterial({
      color: c, emissive: c, emissiveIntensity: 0.15, roughness: 0.6, metalness: 0.3,
    });
  }
  return bodyMatCache[protocol];
}

// Shared geometries — created once
const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 6);
const lightGeo = new THREE.SphereGeometry(0.12, 4, 4);

function mergeGeoList(geos, material) {
  if (geos.length === 0) return null;
  return new THREE.Mesh(mergeGeometries(geos), material);
}

function makeWheelGeos(positions) {
  return positions.map(([x, y, z]) => {
    const g = wheelGeo.clone();
    g.rotateZ(Math.PI / 2);
    g.translate(x, y, z);
    return g;
  });
}

function makeLightGeos(positions) {
  return positions.map(([x, y, z]) => {
    const g = lightGeo.clone();
    g.translate(x, y, z);
    return g;
  });
}

// Each factory returns a Group with 4-5 merged meshes max (body, wheels, glass, headlights, taillights)
// instead of 10-15 individual meshes

function buildVehicle(parts) {
  const group = new THREE.Group();
  for (const { geos, material } of parts) {
    if (geos.length === 0) continue;
    group.add(new THREE.Mesh(mergeGeometries(geos), material));
  }
  return group;
}

function createSedan(protocol = 'tcp_other') {
  const bm = bodyMat(protocol);
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(1.8, 0.6, 4.0); g.translate(0, 0.5, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(1.6, 0.5, 2.0); g.translate(0, 1.05, -0.2); return g; })(),
  ];
  const glassGeos = [
    (() => { const g = new THREE.BoxGeometry(1.5, 0.45, 0.1); g.rotateX(-0.3); g.translate(0, 1.0, 0.75); return g; })(),
  ];
  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: makeWheelGeos([[-0.9,0.15,1.2],[0.9,0.15,1.2],[-0.9,0.15,-1.2],[0.9,0.15,-1.2]]), material: sharedMats.wheel },
    { geos: glassGeos, material: sharedMats.glass },
    { geos: makeLightGeos([[-0.6,0.5,2.0],[0.6,0.5,2.0]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[-0.6,0.5,-2.0],[0.6,0.5,-2.0]]), material: sharedMats.taillight },
  ]);
  group.userData.vehicleType = 'Sedan';
  return group;
}

function createCityBus() {
  const bm = bodyMat('https');
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(2.2, 1.8, 8.0); g.translate(0, 1.1, 0); return g; })(),
  ];
  const glassGeos = [
    (() => { const g = new THREE.BoxGeometry(2.0, 1.2, 0.1); g.translate(0, 1.3, 4.0); return g; })(),
  ];
  // Side windows merged
  for (let z = -3; z <= 3; z += 1.2) {
    for (const x of [-1.12, 1.12]) {
      const g = new THREE.BoxGeometry(0.05, 0.6, 0.8);
      g.translate(x, 1.5, z);
      glassGeos.push(g);
    }
  }
  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: makeWheelGeos([[-1.1,0.15,2.8],[1.1,0.15,2.8],[-1.1,0.15,-2.8],[1.1,0.15,-2.8]]), material: sharedMats.wheel },
    { geos: glassGeos, material: sharedMats.glass },
    { geos: makeLightGeos([[-0.8,0.8,4.0],[0.8,0.8,4.0]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[-0.8,0.8,-4.0],[0.8,0.8,-4.0]]), material: sharedMats.taillight },
  ]);
  group.userData.vehicleType = 'City bus';
  return group;
}

function createSportsCar() {
  const bm = bodyMat('quic');
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(1.9, 0.45, 4.2); g.translate(0, 0.4, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(1.5, 0.35, 1.6); g.translate(0, 0.8, -0.3); return g; })(),
  ];
  const glassGeos = [
    (() => { const g = new THREE.BoxGeometry(1.4, 0.3, 0.1); g.rotateX(-0.4); g.translate(0, 0.75, 0.5); return g; })(),
  ];
  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: makeWheelGeos([[-0.95,0.15,1.4],[0.95,0.15,1.4],[-0.95,0.15,-1.4],[0.95,0.15,-1.4]]), material: sharedMats.wheel },
    { geos: glassGeos, material: sharedMats.glass },
    { geos: makeLightGeos([[-0.7,0.4,2.1],[0.7,0.4,2.1]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[-0.7,0.4,-2.1],[0.7,0.4,-2.1]]), material: sharedMats.taillight },
  ]);
  group.userData.vehicleType = 'Sports car';
  return group;
}

function createBoxTruck() {
  const bm = bodyMat('http');
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(2.0, 1.4, 2.0); g.translate(0, 0.9, 2.0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(2.2, 2.0, 4.0); g.translate(0, 1.2, -0.8); return g; })(),
  ];
  const glassGeos = [
    (() => { const g = new THREE.BoxGeometry(1.8, 0.9, 0.1); g.translate(0, 1.2, 3.0); return g; })(),
  ];
  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: makeWheelGeos([[-1.0,0.15,2.2],[1.0,0.15,2.2],[-1.1,0.15,-2.0],[1.1,0.15,-2.0]]), material: sharedMats.wheel },
    { geos: glassGeos, material: sharedMats.glass },
    { geos: makeLightGeos([[-0.7,0.7,3.0],[0.7,0.7,3.0]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[-0.8,0.7,-2.8],[0.8,0.7,-2.8]]), material: sharedMats.taillight },
  ]);
  group.userData.vehicleType = 'Box truck';
  return group;
}

function createMotorcycle() {
  const bm = bodyMat('dns');
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(0.4, 0.5, 2.5); g.translate(0, 0.6, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(0.5, 0.2, 1.0); g.translate(0, 0.95, -0.2); return g; })(),
    (() => { const g = new THREE.BoxGeometry(0.8, 0.15, 0.15); g.translate(0, 1.0, 0.8); return g; })(),
  ];
  const wheelGeos = [
    (() => { const g = new THREE.CylinderGeometry(0.35, 0.35, 0.15, 8); g.rotateZ(Math.PI/2); g.translate(0, 0.35, 1.0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.35, 0.35, 0.15, 8); g.rotateZ(Math.PI/2); g.translate(0, 0.35, -0.8); return g; })(),
  ];
  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: wheelGeos, material: sharedMats.wheel },
    { geos: makeLightGeos([[0,0.7,1.25]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[0,0.65,-1.25]]), material: sharedMats.taillight },
  ]);
  group.userData.vehicleType = 'Motorcycle';
  return group;
}

function createTaxi() {
  const bm = bodyMat('ssh');
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(1.8, 0.6, 4.0); g.translate(0, 0.5, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(1.6, 0.5, 2.0); g.translate(0, 1.05, -0.2); return g; })(),
  ];
  const signGeos = [
    (() => { const g = new THREE.BoxGeometry(0.6, 0.25, 0.3); g.translate(0, 1.45, -0.2); return g; })(),
  ];
  const glassGeos = [
    (() => { const g = new THREE.BoxGeometry(1.5, 0.45, 0.1); g.rotateX(-0.3); g.translate(0, 1.0, 0.75); return g; })(),
  ];
  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: makeWheelGeos([[-0.9,0.15,1.2],[0.9,0.15,1.2],[-0.9,0.15,-1.2],[0.9,0.15,-1.2]]), material: sharedMats.wheel },
    { geos: glassGeos, material: sharedMats.glass },
    { geos: signGeos, material: sharedMats.taxiSign },
    { geos: makeLightGeos([[-0.6,0.5,2.0],[0.6,0.5,2.0]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[-0.6,0.5,-2.0],[0.6,0.5,-2.0]]), material: sharedMats.taillight },
  ]);
  group.userData.vehicleType = 'Taxi';
  return group;
}

function createPanelVan() {
  const bm = bodyMat('udp_other');
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(2.0, 1.6, 4.5); g.translate(0, 1.0, 0); return g; })(),
  ];
  const glassGeos = [
    (() => { const g = new THREE.BoxGeometry(1.8, 1.0, 0.1); g.translate(0, 1.2, 2.25); return g; })(),
  ];
  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: makeWheelGeos([[-1.0,0.15,1.5],[1.0,0.15,1.5],[-1.0,0.15,-1.5],[1.0,0.15,-1.5]]), material: sharedMats.wheel },
    { geos: glassGeos, material: sharedMats.glass },
    { geos: makeLightGeos([[-0.7,0.7,2.25],[0.7,0.7,2.25]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[-0.7,0.7,-2.25],[0.7,0.7,-2.25]]), material: sharedMats.taillight },
  ]);
  group.userData.vehicleType = 'Panel van';
  return group;
}

function createPoliceCar() {
  const bm = new THREE.MeshStandardMaterial({ color: 0x2244aa, emissive: 0x2244aa, emissiveIntensity: 0.1, roughness: 0.6, metalness: 0.3 });
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(1.8, 0.6, 4.0); g.translate(0, 0.5, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(1.6, 0.5, 2.0); g.translate(0, 1.05, -0.2); return g; })(),
    (() => { const g = new THREE.BoxGeometry(1.2, 0.2, 0.5); g.translate(0, 1.45, -0.2); return g; })(),
  ];
  const glassGeos = [
    (() => { const g = new THREE.BoxGeometry(1.5, 0.45, 0.1); g.rotateX(-0.3); g.translate(0, 1.0, 0.75); return g; })(),
  ];

  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: makeWheelGeos([[-0.9,0.15,1.2],[0.9,0.15,1.2],[-0.9,0.15,-1.2],[0.9,0.15,-1.2]]), material: sharedMats.wheel },
    { geos: glassGeos, material: sharedMats.glass },
    { geos: makeLightGeos([[-0.6,0.5,2.0],[0.6,0.5,2.0]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[-0.6,0.5,-2.0],[0.6,0.5,-2.0]]), material: sharedMats.taillight },
  ]);

  // Police lights remain separate meshes so we can animate them
  const redLight = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 6), sharedMats.redFlash.clone());
  redLight.position.set(-0.35, 1.55, -0.2);
  group.add(redLight);

  const blueLight = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 6), sharedMats.blueFlash.clone());
  blueLight.position.set(0.35, 1.55, -0.2);
  group.add(blueLight);

  group.userData.redLight = redLight;
  group.userData.blueLight = blueLight;
  group.userData.vehicleType = 'Police car';
  return group;
}

function createBicycle() {
  const bm = bodyMat('arp');
  const frameGeos = [
    (() => { const g = new THREE.BoxGeometry(0.15, 0.5, 1.4); g.translate(0, 0.55, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(0.1, 0.1, 0.8); g.rotateX(0.3); g.translate(0, 0.8, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(0.6, 0.08, 0.08); g.translate(0, 0.9, 0.5); return g; })(),
    (() => { const g = new THREE.BoxGeometry(0.25, 0.08, 0.3); g.translate(0, 0.9, -0.2); return g; })(),
  ];
  const wheelGeos = [
    (() => { const g = new THREE.TorusGeometry(0.3, 0.04, 4, 8); g.translate(0, 0.3, 0.55); return g; })(),
    (() => { const g = new THREE.TorusGeometry(0.3, 0.04, 4, 8); g.translate(0, 0.3, -0.55); return g; })(),
  ];
  const group = buildVehicle([
    { geos: frameGeos, material: bm },
    { geos: wheelGeos, material: sharedMats.wheel },
  ]);
  group.userData.vehicleType = 'Bicycle';
  return group;
}

function createHatchback() {
  const bm = bodyMat('other');
  const bodyGeos = [
    (() => { const g = new THREE.BoxGeometry(1.7, 0.6, 3.4); g.translate(0, 0.5, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(1.5, 0.5, 1.6); g.translate(0, 1.05, -0.3); return g; })(),
  ];
  const glassGeos = [
    (() => { const g = new THREE.BoxGeometry(1.4, 0.45, 0.1); g.rotateX(-0.35); g.translate(0, 1.0, 0.5); return g; })(),
    (() => { const g = new THREE.BoxGeometry(1.3, 0.35, 0.1); g.rotateX(0.4); g.translate(0, 1.0, -1.1); return g; })(),
  ];
  const group = buildVehicle([
    { geos: bodyGeos, material: bm },
    { geos: makeWheelGeos([[-0.85,0.15,1.0],[0.85,0.15,1.0],[-0.85,0.15,-1.0],[0.85,0.15,-1.0]]), material: sharedMats.wheel },
    { geos: glassGeos, material: sharedMats.glass },
    { geos: makeLightGeos([[-0.55,0.5,1.7],[0.55,0.5,1.7]]), material: sharedMats.headlight },
    { geos: makeLightGeos([[-0.55,0.5,-1.7],[0.55,0.5,-1.7]]), material: sharedMats.taillight },
  ]);
  group.userData.vehicleType = 'Hatchback';
  return group;
}

const VEHICLE_FACTORIES = {
  https:     createCityBus,
  quic:      createSportsCar,
  http:      createBoxTruck,
  dns:       createMotorcycle,
  ssh:       createTaxi,
  tcp_other: () => createSedan('tcp_other'),
  udp_other: createPanelVan,
  icmp:      createPoliceCar,
  arp:       createBicycle,
  other:     createHatchback,
};

export function createVehicle(protocol) {
  const factory = VEHICLE_FACTORIES[protocol] || VEHICLE_FACTORIES.other;
  const vehicle = factory();
  vehicle.userData.protocol = protocol;
  return vehicle;
}

export { COLORS };
