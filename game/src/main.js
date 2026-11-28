// Flipfall Mines — a first-person voxel sandbox with gravity flipping.
// Hand-written WebGL, procedural textures, no libraries, no network.
// Twist: press G to flip gravity; sky islands hold half the gems.
'use strict';

// ---------- seeded RNG + noise ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const params = new URLSearchParams(location.search);
const SEED = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
const SHOT = params.get('shot') || '';
const rng = mulberry32(SEED * 2654435761 >>> 0);

// ---------- world ----------
const SX = 48, SY = 30, SZ = 48;
const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, WOOD = 4, LEAVES = 5, SAND = 6,
      PLANKS = 7, GLASS = 8, GEMORE = 9, BEDROCK = 10, BRICK = 11;
const world = new Uint8Array(SX * SY * SZ);
const idx = (x, y, z) => (y * SZ + z) * SX + x;
const inB = (x, y, z) => x >= 0 && x < SX && y >= 0 && y < SY && z >= 0 && z < SZ;
const getB = (x, y, z) => (inB(x, y, z) ? world[idx(x, y, z)] : AIR);
const setB = (x, y, z, v) => { if (inB(x, y, z)) world[idx(x, y, z)] = v; };
const solid = (x, y, z) => getB(x, y, z) !== AIR;

// value noise
const grid = new Float32Array(64 * 64);
for (let i = 0; i < grid.length; i++) grid[i] = rng();
function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const s = (a, b) => grid[((b & 63) * 64) + (a & 63)];
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return s(xi, zi) * (1 - u) * (1 - v) + s(xi + 1, zi) * u * (1 - v) +
         s(xi, zi + 1) * (1 - u) * v + s(xi + 1, zi + 1) * u * v;
}
function heightAt(x, z) {
  const n = noise2(x * 0.055, z * 0.055) * 0.72 + noise2(x * 0.16, z * 0.16) * 0.28;
  return 7 + Math.floor(n * 7);
}

function genWorld() {
  world.fill(AIR);
  for (let x = 0; x < SX; x++) for (let z = 0; z < SZ; z++) {
    const h = heightAt(x, z);
    for (let y = 0; y <= h; y++) {
      let b = STONE;
      if (y === 0) b = BEDROCK;
      else if (y === h) b = h <= 8 ? SAND : GRASS;
      else if (y > h - 3) b = h <= 8 ? SAND : DIRT;
      else if (y < 8 && rng() < 0.012) b = GEMORE;
      setB(x, y, z, b);
    }
  }
  // trees
  for (let i = 0; i < 26; i++) {
    const x = 3 + Math.floor(rng() * (SX - 6)), z = 3 + Math.floor(rng() * (SZ - 6));
    const h = heightAt(x, z);
    if (getB(x, h, z) !== GRASS) continue;
    const th = 3 + Math.floor(rng() * 2);
    for (let y = h + 1; y <= h + th; y++) setB(x, y, z, WOOD);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy <= 1; dy++) {
      if (dx === 0 && dz === 0 && dy === 0) continue;
      if (rng() < 0.85) setB(x + dx, h + th + dy, z + dz, LEAVES);
    }
    setB(x, h + th + 2, z, LEAVES);
  }
  // sky islands with gems (reachable only by flipping gravity)
  const islands = [[10, 24, 12], [36, 26, 30], [24, 23, 40]];
  for (const [cx, cy, cz] of islands) {
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      const d = Math.abs(dx) + Math.abs(dz);
      if (d > 4) continue;
      setB(cx + dx, cy, cz + dz, GRASS);
      setB(cx + dx, cy - 1, cz + dz, DIRT);
      if (d <= 2) setB(cx + dx, cy - 2, cz + dz, STONE);
    }
    setB(cx, cy - 3, cz, STONE);
    setB(cx - 1, cy + 1, cz, GEMORE);
    setB(cx + 1, cy + 1, cz + 1, GEMORE);
    setB(cx, cy + 1, cz - 1, GEMORE);
    setB(cx + 2, cy + 1, cz - 1, WOOD);
    setB(cx + 2, cy + 2, cz - 1, LEAVES);
  }
  // a starter hut near spawn
  const hx = 22, hz = 20, hy = heightAt(hx, hz) + 1;
  for (let dx = 0; dx < 4; dx++) for (let dz = 0; dz < 4; dz++) setB(hx + dx, hy - 1, hz + dz, PLANKS);
  for (let y = hy; y < hy + 2; y++) {
    setB(hx, y, hz, PLANKS); setB(hx + 3, y, hz, PLANKS);
    setB(hx, y, hz + 3, PLANKS); setB(hx + 3, y, hz + 3, PLANKS);
  }
  for (let dx = -1; dx < 5; dx++) for (let dz = -1; dz < 5; dz++) setB(hx + dx, hy + 2, hz + dz, WOOD);
}

// ---------- textures (procedural atlas) ----------
const TILE = { grassTop: 0, grassSide: 1, dirt: 2, stone: 3, woodSide: 4, woodTop: 5, leaves: 6, sand: 7, planks: 8, glass: 9, gemore: 10, bedrock: 11, brick: 12, shade: 13 };
function makeAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const tr = mulberry32(12345);
  const tile = (t, base, speck, n = 260, extra) => {
    const ox = (t % 4) * 64, oy = Math.floor(t / 4) * 64;
    g.fillStyle = base; g.fillRect(ox, oy, 64, 64);
    for (let i = 0; i < n; i++) {
      g.fillStyle = speck[Math.floor(tr() * speck.length)];
      g.fillRect(ox + Math.floor(tr() * 60), oy + Math.floor(tr() * 60), 4, 4);
    }
    if (extra) extra(ox, oy);
  };
  tile(TILE.grassTop, '#5fae3f', ['#6fc24e', '#4f9c34', '#7ccc5c']);
  tile(TILE.grassSide, '#8a5f3c', ['#7a5233', '#9a6c44'], 200, (ox, oy) => {
    g.fillStyle = '#5fae3f'; g.fillRect(ox, oy, 64, 14);
    for (let i = 0; i < 14; i++) g.fillRect(ox + Math.floor(tr() * 60), oy + 10 + Math.floor(tr() * 8), 4, 6);
  });
  tile(TILE.dirt, '#8a5f3c', ['#7a5233', '#9a6c44', '#6e482a']);
  tile(TILE.stone, '#7d7d82', ['#6e6e73', '#8c8c91', '#5f5f64']);
  tile(TILE.woodSide, '#6b4a2b', ['#5d3f24', '#7a5733'], 140, (ox, oy) => {
    g.fillStyle = 'rgba(0,0,0,.25)';
    for (let x = 6; x < 64; x += 14) g.fillRect(ox + x, oy, 3, 64);
  });
  tile(TILE.woodTop, '#b08b4f', ['#a07c42', '#c09a5c'], 120, (ox, oy) => {
    g.strokeStyle = '#6b4a2b'; g.lineWidth = 3;
    g.strokeRect(ox + 6, oy + 6, 52, 52); g.strokeRect(ox + 18, oy + 18, 28, 28);
  });
  tile(TILE.leaves, '#3e7d2c', ['#356b24', '#4c9138', '#2c5c1e'], 420);
  tile(TILE.sand, '#e3d29b', ['#d8c58a', '#eee0ae']);
  tile(TILE.planks, '#b08b4f', ['#a07c42', '#c09a5c'], 120, (ox, oy) => {
    g.fillStyle = 'rgba(0,0,0,.3)';
    for (let y = 15; y < 64; y += 16) g.fillRect(ox, oy + y, 64, 3);
  });
  tile(TILE.glass, '#cfe8ef', ['#ffffff'], 8, (ox, oy) => {
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 4; g.strokeRect(ox + 2, oy + 2, 60, 60);
    g.beginPath(); g.moveTo(ox + 12, oy + 50); g.lineTo(ox + 34, oy + 14); g.stroke();
  });
  tile(TILE.gemore, '#7d7d82', ['#6e6e73', '#8c8c91'], 160, (ox, oy) => {
    g.fillStyle = '#4de3ff';
    for (const [x, y] of [[14, 16], [40, 30], [24, 44], [48, 48]]) {
      g.beginPath(); g.moveTo(ox + x, oy + y - 7); g.lineTo(ox + x + 6, oy + y); g.lineTo(ox + x, oy + y + 7); g.lineTo(ox + x - 6, oy + y); g.fill();
    }
  });
  tile(TILE.bedrock, '#3a3a3f', ['#2c2c30', '#4a4a50', '#222226'], 300);
  tile(TILE.brick, '#9a4a3a', ['#8c4032', '#a85544'], 120, (ox, oy) => {
    g.fillStyle = '#cbb9a8';
    for (let y = 15; y < 64; y += 16) g.fillRect(ox, oy + y, 64, 3);
    for (let r = 0; r < 4; r++) for (let x = (r % 2) * 16; x < 64; x += 32) g.fillRect(ox + x, oy + r * 16, 3, 16);
  });
  tile(TILE.shade, '#14161f', ['#1d2030', '#0c0e14'], 120, (ox, oy) => {
    g.fillStyle = '#ff4d6d'; g.fillRect(ox + 16, oy + 24, 8, 6); g.fillRect(ox + 40, oy + 24, 8, 6);
  });
  return c;
}
function faceTile(b, face) { // face: 0 +x 1 -x 2 +y 3 -y 4 +z 5 -z
  switch (b) {
    case GRASS: return face === 2 ? TILE.grassTop : face === 3 ? TILE.dirt : TILE.grassSide;
    case DIRT: return TILE.dirt;
    case STONE: return TILE.stone;
    case WOOD: return (face === 2 || face === 3) ? TILE.woodTop : TILE.woodSide;
    case LEAVES: return TILE.leaves;
    case SAND: return TILE.sand;
    case PLANKS: return TILE.planks;
    case GLASS: return TILE.glass;
    case GEMORE: return TILE.gemore;
    case BEDROCK: return TILE.bedrock;
    case BRICK: return TILE.brick;
  }
  return TILE.stone;
}

// ---------- WebGL ----------
const canvas = document.getElementById('game');
const gl = canvas.getContext('webgl', { antialias: true });
if (!gl) document.body.innerHTML = '<p style="color:#fff;font-family:sans-serif;padding:20px">WebGL is not available in this browser.</p>';

const VS = `
attribute vec3 pos; attribute vec2 uv; attribute float shade;
uniform mat4 mvp; varying vec2 vuv; varying float vsh; varying float vdist;
void main(){ vuv = uv; vsh = shade; vec4 p = mvp * vec4(pos,1.0); vdist = p.w; gl_Position = p; }`;
const FS = `
precision mediump float;
uniform sampler2D tex; uniform float daylight; uniform vec3 fogColor;
varying vec2 vuv; varying float vsh; varying float vdist;
void main(){
  vec4 c = texture2D(tex, vuv);
  c.rgb *= vsh * (0.25 + 0.75 * daylight);
  float f = clamp((vdist - 26.0) / 46.0, 0.0, 1.0);
  c.rgb = mix(c.rgb, fogColor, f * 0.85);
  gl_FragColor = c;
}`;
function shader(type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog); gl.useProgram(prog);
const aPos = gl.getAttribLocation(prog, 'pos'), aUv = gl.getAttribLocation(prog, 'uv'), aSh = gl.getAttribLocation(prog, 'shade');
const uMvp = gl.getUniformLocation(prog, 'mvp'), uDay = gl.getUniformLocation(prog, 'daylight'), uFog = gl.getUniformLocation(prog, 'fogColor');
const tex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeAtlas());
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.enable(gl.DEPTH_TEST);

// mesh
const FACES = [
  { d: [1, 0, 0], s: 0.8, v: [[1, 0, 1], [1, 1, 1], [1, 1, 0], [1, 0, 0]] },
  { d: [-1, 0, 0], s: 0.8, v: [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]] },
  { d: [0, 1, 0], s: 1.0, v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { d: [0, -1, 0], s: 0.55, v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { d: [0, 0, 1], s: 0.68, v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { d: [0, 0, -1], s: 0.68, v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const bufPos = gl.createBuffer(), bufUv = gl.createBuffer(), bufSh = gl.createBuffer(), bufIx = gl.createBuffer();
let indexCount = 0;
function rebuildMesh() {
  const P = [], U = [], S = [], I = [];
  let n = 0;
  for (let y = 0; y < SY; y++) for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) {
    const b = getB(x, y, z); if (!b) continue;
    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const nb = getB(x + F.d[0], y + F.d[1], z + F.d[2]);
      if (nb !== AIR && nb !== GLASS && b !== GLASS) continue;
      if (nb === GLASS && b === GLASS) continue;
      const t = faceTile(b, f), tu = (t % 4) / 4, tv = 1 - (Math.floor(t / 4) + 1) / 4, ts = 1 / 4;
      const uvs = [[tu, tv], [tu + ts, tv], [tu + ts, tv + ts], [tu, tv + ts]];
      for (let k = 0; k < 4; k++) {
        P.push(x + F.v[k][0], y + F.v[k][1], z + F.v[k][2]);
        U.push(uvs[k][0], uvs[k][1]); S.push(F.s);
      }
      I.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
    }
  }
  indexCount = I.length;
  gl.bindBuffer(gl.ARRAY_BUFFER, bufPos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, bufUv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(U), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, bufSh); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufIx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.DYNAMIC_DRAW);
}

// dynamic entity buffer (shades + block highlight)
const ePos = gl.createBuffer(), eUv = gl.createBuffer(), eSh = gl.createBuffer(), eIx = gl.createBuffer();
let eCount = 0;
function buildEntities(shades, hit) {
  const P = [], U = [], S = [], I = []; let n = 0;
  const box = (cx, cy, cz, s, tile, sh) => {
    const tu = (tile % 4) / 4, tv = 1 - (Math.floor(tile / 4) + 1) / 4, ts = 1 / 4;
    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const uvs = [[tu, tv], [tu + ts, tv], [tu + ts, tv + ts], [tu, tv + ts]];
      for (let k = 0; k < 4; k++) {
        P.push(cx + (F.v[k][0] - 0.5) * s, cy + (F.v[k][1] - 0.5) * s, cz + (F.v[k][2] - 0.5) * s);
        U.push(uvs[k][0], uvs[k][1]); S.push(sh);
      }
      I.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
    }
  };
  for (const sh of shades) box(sh.x, sh.y + Math.sin(sh.bob) * 0.15, sh.z, 0.9, TILE.shade, 1.1);
  if (hit) box(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, 1.04, TILE.glass, 1.5);
  eCount = I.length;
  gl.bindBuffer(gl.ARRAY_BUFFER, ePos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, eUv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(U), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, eSh); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eIx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.DYNAMIC_DRAW);
}

// ---------- matrices ----------
function perspective(fov, asp, near, far) {
  const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
  return [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function viewMatrix(eye, yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const fwd = [-sy * cp, sp, -cy * cp];
  let right = [cy, 0, -sy];
  let up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  const r2 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
  const u2 = [up[0] * cr - right[0] * sr, up[1] * cr - right[1] * sr, up[2] * cr - right[2] * sr];
  right = r2; up = u2;
  return [
    right[0], up[0], -fwd[0], 0,
    right[1], up[1], -fwd[1], 0,
    right[2], up[2], -fwd[2], 0,
    -(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]),
    -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]),
    (fwd[0] * eye[0] + fwd[1] * eye[1] + fwd[2] * eye[2]), 1,
  ];
}

// ---------- player ----------
const SPAWN = [24.5, 0, 24.5];
const player = {
  x: SPAWN[0], y: 20, z: SPAWN[2], vx: 0, vy: 0, vz: 0,
  yaw: 0.6, pitch: -0.1, g: -1, roll: 0, rollT: 0, onGround: false, flipCd: 0,
};
const HALF = 0.3, HEIGHT = 1.8;
function playerBox(px, py, pz, g) {
  const top = py - g * HEIGHT;
  return { x0: px - HALF, x1: px + HALF, y0: Math.min(py, top), y1: Math.max(py, top), z0: pz - HALF, z1: pz + HALF };
}
function collides(px, py, pz, g) {
  const b = playerBox(px, py, pz, g);
  for (let x = Math.floor(b.x0); x <= Math.floor(b.x1 - 1e-4); x++)
    for (let y = Math.floor(b.y0); y <= Math.floor(b.y1 - 1e-4); y++)
      for (let z = Math.floor(b.z0); z <= Math.floor(b.z1 - 1e-4); z++)
        if (solid(x, y, z)) return true;
  return false;
}
function moveAxis(axis, amt) {
  if (amt === 0) return;
  const p = player;
  const nx = axis === 0 ? p.x + amt : p.x, ny = axis === 1 ? p.y + amt : p.y, nz = axis === 2 ? p.z + amt : p.z;
  if (!collides(nx, ny, nz, p.g)) { p.x = nx; p.y = ny; p.z = nz; return; }
  // step to contact
  let lo = 0, hi = amt;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const mx = axis === 0 ? p.x + mid : p.x, my = axis === 1 ? p.y + mid : p.y, mz = axis === 2 ? p.z + mid : p.z;
    if (collides(mx, my, mz, p.g)) hi = mid; else lo = mid;
  }
  if (axis === 0) { p.x += lo; p.vx = 0; }
  if (axis === 1) { p.y += lo; if (Math.sign(amt) === p.g) p.onGround = true; p.vy = 0; }
  if (axis === 2) { p.z += lo; p.vz = 0; }
}
function respawn() {
  player.x = SPAWN[0]; player.z = SPAWN[2];
  player.y = heightAt(24, 24) + 1.01; player.vx = player.vy = player.vz = 0;
  player.g = -1; player.rollT = 0;
}

// raycast (DDA)
function raycast(maxD = 6) {
  const eye = eyePos();
  const cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);
  const dir = [-Math.sin(player.yaw) * cp, sp, -Math.cos(player.yaw) * cp];
  let x = Math.floor(eye[0]), y = Math.floor(eye[1]), z = Math.floor(eye[2]);
  const step = [dir[0] > 0 ? 1 : -1, dir[1] > 0 ? 1 : -1, dir[2] > 0 ? 1 : -1];
  const td = [Math.abs(1 / (dir[0] || 1e-9)), Math.abs(1 / (dir[1] || 1e-9)), Math.abs(1 / (dir[2] || 1e-9))];
  const tm = [
    ((dir[0] > 0 ? x + 1 - eye[0] : eye[0] - x)) * td[0],
    ((dir[1] > 0 ? y + 1 - eye[1] : eye[1] - y)) * td[1],
    ((dir[2] > 0 ? z + 1 - eye[2] : eye[2] - z)) * td[2],
  ];
  let face = [0, 0, 0], t = 0;
  for (let i = 0; i < 128; i++) {
    const b = getB(x, y, z);
    if (b !== AIR && i > 0) return { x, y, z, fx: x - face[0], fy: y - face[1], fz: z - face[2], block: b };
    if (tm[0] < tm[1] && tm[0] < tm[2]) { x += step[0]; t = tm[0]; tm[0] += td[0]; face = [step[0], 0, 0]; }
    else if (tm[1] < tm[2]) { y += step[1]; t = tm[1]; tm[1] += td[1]; face = [0, step[1], 0]; }
    else { z += step[2]; t = tm[2]; tm[2] += td[2]; face = [0, 0, step[2]]; }
    if (t > maxD) return null;
  }
  return null;
}
function eyePos() {
  return [player.x, player.y - player.g * 1.62, player.z];
}

// ---------- game state ----------
const HOTBAR = [DIRT, STONE, WOOD, PLANKS, SAND, GLASS, BRICK];
const NAMES = { [DIRT]: 'Dirt', [STONE]: 'Stone', [WOOD]: 'Wood', [PLANKS]: 'Planks', [SAND]: 'Sand', [GLASS]: 'Glass', [BRICK]: 'Brick', [GRASS]: 'Grass', [LEAVES]: 'Leaves' };
const COLORS = { [DIRT]: '#8a5f3c', [STONE]: '#7d7d82', [WOOD]: '#6b4a2b', [PLANKS]: '#b08b4f', [SAND]: '#e3d29b', [GLASS]: '#cfe8ef', [BRICK]: '#9a4a3a' };
let inv = {}, sel = 0, gems = 0, hearts = 3, elapsed = 0, playing = false, won = false;
let shades = [], shadeTimer = 0, msgTimer = 0;
const keys = {};
function resetInv() { inv = { [DIRT]: 12, [STONE]: 0, [WOOD]: 6, [PLANKS]: 12, [SAND]: 0, [GLASS]: 4, [BRICK]: 0 }; }

// tiny synth
let AC = null;
function beep(f, d = 0.08, type = 'square', v = 0.05) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(v, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + d);
    o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + d);
  } catch (e) { /* no audio */ }
}
function showMsg(t) {
  const m = document.getElementById('msg'); m.textContent = t; msgTimer = 2.6;
}

// ---------- HUD ----------
const hotbarEl = document.getElementById('hotbar');
function drawHotbar() {
  hotbarEl.innerHTML = '';
  HOTBAR.forEach((b, i) => {
    const d = document.createElement('div');
    d.className = 'slot' + (i === sel ? ' sel' : '');
    d.innerHTML = `<div class="sw" style="background:${COLORS[b]}"></div>${NAMES[b]} ×${inv[b] || 0}`;
    hotbarEl.appendChild(d);
  });
}
function drawHud(daylight) {
  document.getElementById('gems').textContent = `◆ ${gems} / 8`;
  document.getElementById('hearts').textContent = '♥'.repeat(hearts) + '♡'.repeat(3 - hearts);
  document.getElementById('clock').textContent = daylight > 0.45 ? '☀ Day' : daylight > 0.2 ? '☀ Dusk' : '☾ Night';
  document.getElementById('grav').textContent = player.g < 0 ? '▼ Gravity down' : '▲ Gravity UP';
  const s = Math.floor(elapsed);
  document.getElementById('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  drawHotbar();
}

// ---------- actions ----------
function flipGravity() {
  if (player.flipCd > 0 || !playing) return;
  player.g = -player.g;
  player.rollT = player.g > 0 ? Math.PI : 0;
  player.vy = 0; player.flipCd = 0.5;
  // nudge out of geometry after flip
  if (collides(player.x, player.y, player.z, player.g)) player.y += player.g * 0.4;
  beep(player.g > 0 ? 520 : 300, 0.16, 'sawtooth', 0.06);
  showMsg(player.g > 0 ? 'Gravity flipped — falling UP!' : 'Gravity restored.');
}
function mine() {
  const hit = raycast(); if (!hit) return;
  if (hit.block === BEDROCK) { showMsg('Bedrock is unbreakable.'); return; }
  setB(hit.x, hit.y, hit.z, AIR); rebuildMesh();
  if (hit.block === GEMORE) {
    gems++; beep(880, 0.18, 'sine', 0.08); setTimeout(() => beep(1320, 0.2, 'sine', 0.07), 90);
    showMsg(`Gem ${gems} of 8!`);
    if (gems >= 8) winGame();
  } else {
    const give = hit.block === GRASS ? DIRT : hit.block;
    if (inv[give] !== undefined) inv[give]++;
    beep(180, 0.06, 'square', 0.04);
  }
}
function place() {
  const hit = raycast(); if (!hit) return;
  const b = HOTBAR[sel];
  if ((inv[b] || 0) <= 0) { showMsg(`No ${NAMES[b]} left — mine some!`); return; }
  if (!inB(hit.fx, hit.fy, hit.fz) || getB(hit.fx, hit.fy, hit.fz) !== AIR) return;
  // don't place inside the player
  const pb = playerBox(player.x, player.y, player.z, player.g);
  if (hit.fx + 1 > pb.x0 && hit.fx < pb.x1 && hit.fy + 1 > pb.y0 && hit.fy < pb.y1 && hit.fz + 1 > pb.z0 && hit.fz < pb.z1) return;
  setB(hit.fx, hit.fy, hit.fz, b); inv[b]--; rebuildMesh();
  beep(320, 0.06, 'square', 0.04);
}
function winGame() {
  won = true; playing = false;
  document.exitPointerLock && document.exitPointerLock();
  const s = Math.floor(elapsed);
  document.getElementById('winStats').textContent = `8 gems collected in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. The sky islands are yours.`;
  document.getElementById('win').classList.remove('hidden');
  beep(660, 0.2, 'sine', 0.08); setTimeout(() => beep(990, 0.3, 'sine', 0.08), 150);
}
function hurt() {
  hearts--; beep(120, 0.25, 'sawtooth', 0.09);
  if (hearts <= 0) {
    hearts = 3; respawn(); shades = [];
    showMsg('The shades got you — back to spawn, gems kept.');
  } else showMsg('A shade struck you!');
}

// ---------- input ----------
canvas.addEventListener('click', () => { if (playing && document.pointerLockElement !== canvas) canvas.requestPointerLock(); });
document.getElementById('startBtn').addEventListener('click', startGame);
document.addEventListener('mousemove', (e) => {
  if (!playing || document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch -= e.movementY * 0.0022 * (player.g < 0 ? 1 : -1);
  player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch));
});
document.addEventListener('mousedown', (e) => {
  if (!playing || document.pointerLockElement !== canvas) return;
  if (e.button === 0) mine(); else if (e.button === 2) place();
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyG') flipGravity();
  if (e.code.startsWith('Digit')) { const n = +e.code.slice(5); if (n >= 1 && n <= 7) sel = n - 1; }
  if (e.code === 'KeyR' && (won || playing)) restart();
  if (e.code === 'Space') e.preventDefault();
});
document.addEventListener('keyup', (e) => { keys[e.code] = false; });
document.addEventListener('wheel', (e) => { if (playing) sel = (sel + (e.deltaY > 0 ? 1 : HOTBAR.length - 1)) % HOTBAR.length; });

function startGame() {
  document.getElementById('title').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  playing = true;
  canvas.requestPointerLock && canvas.requestPointerLock();
  showMsg('Mine 8 gems — deep stone and sky islands. G flips gravity!');
}
function restart() {
  genWorld(); rebuildMesh(); resetInv();
  gems = 0; hearts = 3; elapsed = 0; shades = []; won = false;
  document.getElementById('win').classList.add('hidden');
  respawn(); playing = true;
  document.getElementById('hud').classList.remove('hidden');
  showMsg('Fresh world. Mine 8 gems!');
}

// ---------- update ----------
function update(dt) {
  if (!playing) return;
  elapsed += dt;
  player.flipCd = Math.max(0, player.flipCd - dt);
  player.roll += (player.rollT - player.roll) * Math.min(1, dt * 7);
  const sprint = keys.ShiftLeft || keys.ShiftRight;
  const speed = sprint ? 7.2 : 4.6;
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  let mx = 0, mz = 0;
  if (keys.KeyW) { mx += -sy; mz += -cy; }
  if (keys.KeyS) { mx += sy; mz += cy; }
  if (keys.KeyA) { mx += -cy; mz += sy; }
  if (keys.KeyD) { mx += cy; mz += -sy; }
  const ml = Math.hypot(mx, mz) || 1;
  player.vx = (mx / ml) * speed * (mx || mz ? 1 : 0);
  player.vz = (mz / ml) * speed * (mx || mz ? 1 : 0);
  player.vy += player.g * 24 * dt;
  player.vy = Math.max(-30, Math.min(30, player.vy));
  if (keys.Space && player.onGround) { player.vy = -player.g * 8.6; player.onGround = false; beep(240, 0.05, 'square', 0.02); }
  player.onGround = false;
  moveAxis(0, player.vx * dt);
  moveAxis(2, player.vz * dt);
  moveAxis(1, player.vy * dt);
  if (player.y < -6 || player.y > SY + 8) { respawn(); showMsg('You fell out of the world!'); }

  // day cycle + shades
  const dayT = (elapsed % 240) / 240;
  const daylight = Math.max(0, Math.min(1, Math.sin(dayT * Math.PI * 2 - 0.4) * 1.6 + 0.35));
  shadeTimer -= dt;
  if (daylight < 0.3 && shades.length < 4 && shadeTimer <= 0) {
    shadeTimer = 6;
    shades.push({ x: player.x + (rng() - 0.5) * 24, y: player.y + 3, z: player.z + (rng() - 0.5) * 24, bob: rng() * 6 });
    showMsg('Night falls — shades are hunting…');
  }
  if (daylight >= 0.45) shades = [];
  for (const sh of shades) {
    sh.bob += dt * 3;
    const dx = player.x - sh.x, dy = (player.y - player.g * 0.9) - sh.y, dz = player.z - sh.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const sp = 2.1 * dt;
    sh.x += (dx / d) * sp; sh.y += (dy / d) * sp; sh.z += (dz / d) * sp;
    if (d < 1.1) { hurt(); sh.x += (rng() - 0.5) * 16; sh.z += (rng() - 0.5) * 16; }
  }
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) document.getElementById('msg').textContent = ''; }
  return daylight;
}

// ---------- render loop ----------
function resize() {
  canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio;
  gl.viewport(0, 0, canvas.width, canvas.height);
}
addEventListener('resize', resize); resize();

genWorld(); rebuildMesh(); resetInv(); respawn();

// shot modes for screenshots: deterministic staged views
if (SHOT === 'play' || SHOT === 'end') {
  document.getElementById('title').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  playing = SHOT === 'play';
  player.x = 16.5; player.z = 16.5; player.y = heightAt(16, 16) + 1.01;
  player.yaw = 2.35; player.pitch = 0.32;
  gems = SHOT === 'end' ? 8 : 5; elapsed = SHOT === 'end' ? 187 : 96;
  inv[STONE] = 14; inv[BRICK] = 6; sel = 1;
  if (SHOT === 'end') { won = true; document.getElementById('win').classList.remove('hidden'); document.getElementById('winStats').textContent = '8 gems collected in 3:07. The sky islands are yours.'; }
  showMsg(SHOT === 'play' ? 'Gem 5 of 8 — flip gravity (G) for the sky islands!' : '');
}
if (SHOT === 'start') { player.yaw = 2.35; player.pitch = 0.25; player.x = 16.5; player.z = 16.5; player.y = heightAt(16, 16) + 1.01; }

let last = performance.now(), orbit = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  let daylight = 0.85;
  if (playing) daylight = update(dt) ?? daylight;
  else {
    const dayT = (elapsed % 240) / 240;
    daylight = Math.max(0, Math.min(1, Math.sin(dayT * Math.PI * 2 - 0.4) * 1.6 + 0.35));
    if (SHOT === 'start') { orbit += dt * 0.12; player.yaw = 2.35 + Math.sin(orbit) * 0.25; }
  }
  const skyDay = [0.53, 0.81, 0.92], skyNight = [0.04, 0.06, 0.14];
  const sky = skyDay.map((c, i) => skyNight[i] + (c - skyNight[i]) * daylight);
  gl.clearColor(sky[0], sky[1], sky[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const asp = canvas.width / canvas.height;
  const mvp = mul(perspective(1.25, asp, 0.1, 160), viewMatrix(eyePos(), player.yaw, player.pitch, player.roll));
  gl.uniformMatrix4fv(uMvp, false, mvp);
  gl.uniform1f(uDay, daylight);
  gl.uniform3f(uFog, sky[0], sky[1], sky[2]);
  const bind = (p, u, s, ix, count) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, p); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, u); gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, s); gl.enableVertexAttribArray(aSh); gl.vertexAttribPointer(aSh, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ix);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
  };
  bind(bufPos, bufUv, bufSh, bufIx, indexCount);
  buildEntities(shades, playing ? raycast() : null);
  if (eCount) bind(ePos, eUv, eSh, eIx, eCount);
  drawHud(daylight);
}
requestAnimationFrame(frame);
