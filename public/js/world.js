import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HIGHWAY_LENGTH = 400;
const LANE_WIDTH = 3.2;
const NUM_LANES = 5;
const MEDIAN_WIDTH = 1.5;
const ROAD_WIDTH = NUM_LANES * LANE_WIDTH * 2 + MEDIAN_WIDTH;

export { HIGHWAY_LENGTH, LANE_WIDTH, NUM_LANES, MEDIAN_WIDTH, ROAD_WIDTH };

export function createHighway(scene) {
  const group = new THREE.Group();

  const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, HIGHWAY_LENGTH);
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.9, metalness: 0.1 });
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.01;
  group.add(road);

  const sidewalkGeo = new THREE.PlaneGeometry(ROAD_WIDTH + 6, HIGHWAY_LENGTH);
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x111118, roughness: 0.95 });
  const sidewalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
  sidewalk.rotation.x = -Math.PI / 2;
  sidewalk.position.y = 0.005;
  group.add(sidewalk);

  // Merge all yellow median lines into one mesh
  const medianGeos = [];
  const dashTemplate = new THREE.PlaneGeometry(0.2, HIGHWAY_LENGTH);
  for (const offset of [-MEDIAN_WIDTH / 2, MEDIAN_WIDTH / 2]) {
    const g = dashTemplate.clone();
    g.rotateX(-Math.PI / 2);
    g.translate(offset, 0.02, 0);
    medianGeos.push(g);
  }
  const medianMat = new THREE.MeshStandardMaterial({ color: 0xcccc44, emissive: 0x666622, emissiveIntensity: 0.5 });
  group.add(new THREE.Mesh(mergeGeometries(medianGeos), medianMat));

  // Merge all white lane dashes into one mesh
  const dashGeos = [];
  const singleDash = new THREE.PlaneGeometry(0.15, 3);
  singleDash.rotateX(-Math.PI / 2);
  for (let lane = 1; lane < NUM_LANES; lane++) {
    for (const side of [-1, 1]) {
      const x = side * (MEDIAN_WIDTH / 2 + lane * LANE_WIDTH);
      for (let z = -HIGHWAY_LENGTH / 2; z < HIGHWAY_LENGTH / 2; z += 6) {
        const g = singleDash.clone();
        g.translate(x, 0.02, z);
        dashGeos.push(g);
      }
    }
  }
  const whiteLineMat = new THREE.MeshStandardMaterial({ color: 0x888888, emissive: 0x333333, emissiveIntensity: 0.3 });
  group.add(new THREE.Mesh(mergeGeometries(dashGeos), whiteLineMat));

  // Merge edge lines
  const edgeGeos = [];
  const edgeTemplate = new THREE.PlaneGeometry(0.2, HIGHWAY_LENGTH);
  edgeTemplate.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const x = side * (MEDIAN_WIDTH / 2 + NUM_LANES * LANE_WIDTH);
    const g = edgeTemplate.clone();
    g.translate(x, 0.02, 0);
    edgeGeos.push(g);
  }
  const edgeLineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x444444, emissiveIntensity: 0.4 });
  group.add(new THREE.Mesh(mergeGeometries(edgeGeos), edgeLineMat));

  scene.add(group);
  return group;
}

export function createBuildings(scene) {
  const buildingGeos = [];
  const windowGeosBright = [];
  const windowGeosDim = [];

  const buildingColors = [0x0a0a14, 0x0c0c18, 0x08081a, 0x0e0e1c, 0x0b0b15];

  // Seeded pseudo-random for deterministic building placement
  let seed = 42;
  function rand() { seed = (seed * 16807 + 0) % 2147483647; return seed / 2147483647; }

  for (const side of [-1, 1]) {
    let z = -HIGHWAY_LENGTH / 2;
    while (z < HIGHWAY_LENGTH / 2) {
      z += 8 + rand() * 12;
      const rows = 1 + Math.floor(rand() * 3);
      for (let row = 0; row < rows; row++) {
        const w = 6 + rand() * 10;
        const h = 15 + rand() * 65;
        const d = 6 + rand() * 10;
        const baseX = side * (ROAD_WIDTH / 2 + 8 + row * 14 + rand() * 6);

        const geo = new THREE.BoxGeometry(w, h, d);
        geo.translate(baseX, h / 2, z);
        buildingGeos.push(geo);

        const windowRows = Math.floor(h / 4);
        const windowCols = Math.floor(w / 3);
        for (let wy = 0; wy < windowRows; wy++) {
          for (let wx = 0; wx < windowCols; wx++) {
            if (rand() < 0.5) continue;
            const winW = 1.0, winH = 1.5;
            const winX = baseX - w / 2 + 1.5 + wx * (w - 2) / Math.max(windowCols - 1, 1);
            const winY = h / 2 - h / 2 + 3 + wy * 4;
            const bright = rand() < 0.3;

            // Front face window
            if (rand() < 0.6) {
              const wg = new THREE.PlaneGeometry(winW, winH);
              wg.translate(winX, winY, z + d / 2 + 0.05);
              (bright ? windowGeosBright : windowGeosDim).push(wg);
            }
            // Side face window
            if (rand() < 0.3) {
              const wg = new THREE.PlaneGeometry(winW, winH);
              wg.rotateY(side * Math.PI / 2);
              const sx = baseX + side * (w / 2 + 0.05);
              wg.translate(sx, winY, z - d / 2 + 1.5 + wx * 2);
              (bright ? windowGeosBright : windowGeosDim).push(wg);
            }
          }
        }
      }
    }
  }

  // Single merged mesh for all buildings
  const buildMat = new THREE.MeshStandardMaterial({ color: 0x0b0b15, roughness: 0.85, metalness: 0.2 });
  scene.add(new THREE.Mesh(mergeGeometries(buildingGeos), buildMat));

  // Two merged meshes for windows (bright + dim)
  if (windowGeosBright.length > 0) {
    const brightMat = new THREE.MeshStandardMaterial({ color: 0x4466aa, emissive: 0x4466aa, emissiveIntensity: 1.2, roughness: 0.3 });
    scene.add(new THREE.Mesh(mergeGeometries(windowGeosBright), brightMat));
  }
  if (windowGeosDim.length > 0) {
    const dimMat = new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0x223344, emissiveIntensity: 0.4, roughness: 0.3 });
    scene.add(new THREE.Mesh(mergeGeometries(windowGeosDim), dimMat));
  }
}

export function createSign(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(0, 10, 30, 0.7)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#4488ff';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.font = 'bold 100px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#4488ff';
  ctx.shadowBlur = 30;
  ctx.fillStyle = '#88bbff';
  ctx.fillText('PACKET HIGHWAY', canvas.width / 2, canvas.height / 2);
  ctx.shadowBlur = 60;
  ctx.fillText('PACKET HIGHWAY', canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  const signMat = new THREE.MeshStandardMaterial({
    map: texture, emissive: 0xffffff, emissiveMap: texture,
    emissiveIntensity: 0.8, transparent: true, side: THREE.DoubleSide,
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(24, 6), signMat);
  sign.position.set(0, 18, -20);
  scene.add(sign);

  // Merged posts
  const postMat = new THREE.MeshStandardMaterial({ color: 0x222233, metalness: 0.8 });
  const postGeos = [];
  for (const x of [-10, 10]) {
    const g = new THREE.CylinderGeometry(0.2, 0.2, 18, 6);
    g.translate(x, 9, -20);
    postGeos.push(g);
  }
  scene.add(new THREE.Mesh(mergeGeometries(postGeos), postMat));

  const signLight = new THREE.PointLight(0x4488ff, 8, 40);
  signLight.position.set(0, 16, -18);
  scene.add(signLight);

  return sign;
}

export function createStreetLights(scene) {
  const poleGeos = [];
  const armGeos = [];
  const lampGeos = [];

  // Fewer lights: every 50 units instead of 30
  const spacing = 50;

  for (let z = -HIGHWAY_LENGTH / 2 + 10; z < HIGHWAY_LENGTH / 2; z += spacing) {
    for (const side of [-1, 1]) {
      const x = side * (ROAD_WIDTH / 2 + 1);

      const pole = new THREE.CylinderGeometry(0.12, 0.15, 10, 5);
      pole.translate(x, 5, z);
      poleGeos.push(pole);

      const arm = new THREE.BoxGeometry(2.5, 0.1, 0.1);
      arm.translate(x - side * 1.2, 10, z);
      armGeos.push(arm);

      const lamp = new THREE.SphereGeometry(0.3, 6, 6);
      lamp.translate(x - side * 2.4, 10, z);
      lampGeos.push(lamp);

      const light = new THREE.PointLight(0xffaa44, 4, 35, 2);
      light.position.set(x - side * 2.4, 9.5, z);
      scene.add(light);
    }
  }

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x333344, metalness: 0.7 });
  scene.add(new THREE.Mesh(mergeGeometries([...poleGeos, ...armGeos]), poleMat));

  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffaa44, emissive: 0xffaa44, emissiveIntensity: 2 });
  scene.add(new THREE.Mesh(mergeGeometries(lampGeos), lampMat));
}

export function setupLighting(scene) {
  scene.add(new THREE.AmbientLight(0x0a0a1a, 0.8));
  const moon = new THREE.DirectionalLight(0x2233aa, 0.4);
  moon.position.set(50, 100, 30);
  scene.add(moon);
  scene.add(new THREE.HemisphereLight(0x0a0a2a, 0x000008, 0.3));
}

export function setupFog(scene) {
  scene.fog = new THREE.FogExp2(0x020208, 0.006);
  scene.background = new THREE.Color(0x020208);
}

export function getLaneX(laneIndex, direction) {
  const offset = MEDIAN_WIDTH / 2 + LANE_WIDTH / 2;
  if (direction === 'in') return -(offset + laneIndex * LANE_WIDTH);
  return offset + laneIndex * LANE_WIDTH;
}
