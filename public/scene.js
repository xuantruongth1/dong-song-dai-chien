import * as THREE from 'three';
import { createRiverSigns } from './river-signs.js';
import { loadAnglerCharacters } from './characters.js';
import {seatZ,riverTourZ,nearestRiverPlayers} from '/shared/river-layout.js';
import {createNaturalLandscape} from './river-landscape.js';
import {createVipPavilions} from './river-vip.js';

// All movement here is presentation. Fish, gifts, seats and results come from
// the server; reconnecting an overlay cannot change somebody's catch.
const TAU = Math.PI * 2;
const MAX_ACTORS = 28;
const RIVER_HALF = 7.7;
const WORLD_MIN = -850;
const WORLD_MAX = 650;
const tipColors=['#fff0c6','#68ef92','#78f0e2','#659bff','#ffdb68','#d39bff'];
const rodColors = ['#b38a4e', '#75ae67', '#adb9bb', '#69c8db', '#ffce62', '#c495ff'];
const shirtColors = ['#3d81a2', '#c67c43', '#768a5b', '#b35b65', '#d8ba74', '#7276a0', '#428f80'];
const riverX = z => Math.sin(z * .040) * 8.5 + Math.sin(z * .083) * 1.4;
const riverWidth = z => RIVER_HALF + Math.sin(z * .047) * 1.3 + Math.sin(z * .19) * .25;
const clamp = THREE.MathUtils.clamp;
const ease = (v) => v * v * (3 - 2 * v);
const hash = (n) => { const x = Math.sin(n * 127.1 + 31.7) * 43758.5453; return x - Math.floor(x); };
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function createRiverScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .94;
  renderer.shadowMap.enabled = true;
  // Basic depth sampling stays compatible with Electron's ANGLE backend
  // across the offscreen river-reflection and main-window render passes.
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.setClearColor(0x0b1d1c, 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#88c8e3');
  scene.fog = new THREE.FogExp2('#91bed0', 0.0035);
  const camera = new THREE.PerspectiveCamera(46, 9 / 16, 0.15, 350);
  camera.position.set(19, 13, 48);
  const look = v3(0, 1, 0);
  const desiredPosition = camera.position.clone();
  const desiredLook = look.clone();
  let state = null;
  let seatedLeaders = null;
  let stateReceived = 0;
  let elapsed = 0;
  let width = 1;
  let height = 1;
  let viewport = { x: 0, y: 0, width: 1, height: 1 };
  let cameraMode = 'tour';
  let tourTime = 0;
  let disposed = false;
  let activeFishId = '';
  let lastResultId = '';
  let lastGiftEvent = '';
  let fishPosition = null;
  const materials = new Map();
  const geometries = new Map();
  const textures = new Set();
  const actors = new Map();
  const arrivals=new Map();
  const glowCanvas=document.createElement('canvas');glowCanvas.width=glowCanvas.height=64;
  const glowContext=glowCanvas.getContext('2d'),glowGradient=glowContext.createRadialGradient(32,32,0,32,32,32);
  glowGradient.addColorStop(0,'#ffffff');glowGradient.addColorStop(.12,'#ffffffed');glowGradient.addColorStop(.4,'#ffffff65');glowGradient.addColorStop(1,'#ffffff00');glowContext.fillStyle=glowGradient;glowContext.fillRect(0,0,64,64);
  const tipTexture=new THREE.CanvasTexture(glowCanvas);textures.add(tipTexture);

  const animated = [];
  const world = new THREE.Group();
  scene.add(world);
  const surfaceMaps = {};
  let renderFrame = 0;
  let quality = 'medium';
  let characterLibrary = null;
  canvas.dataset.characterStatus = 'loading';
  loadAnglerCharacters().then(library => {
    if (disposed) { library.dispose?.(); return; }
    characterLibrary = library;
    for (const actor of actors.values()) attachDetailedCharacter(actor);
    canvas.dataset.characterStatus = 'ready';
  }).catch(error => { canvas.dataset.characterStatus = 'error'; console.error('[Nhân vật cần thủ]', error); });
  const woodPalette = new Set(['#90734c','#a08355','#68543a','#b59c63','#66513a','#a88958','#bc9c69','#66503b','#c8b584','#ac8e5b','#584b35','#655940','#ceb67a','#897147','#baa068','#a68b58','#7b6745','#9a7d50','#ad905d','#8b7047','#bd9e63','#b89961','#a58a59','#756443','#7c6746','#776449','#a88e5e','#b99a66','#bca26a','#8c794d','#b4965f','#c2a56c','#b19662','#776143','#b8a475']);
  const leafPalette = new Set(['#527c3b','#688d45','#7c9d50','#416f3c','#72994c','#46753c','#69833f','#9aaa59']);

  function material(color, roughness = 0.8, metalness = 0) {
    const key = `${color}:${roughness}:${metalness}`;
    if (!materials.has(key)) {
      const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      if (woodPalette.has(color) && surfaceMaps.wood) { mat.map = surfaceMaps.wood; mat.bumpMap = surfaceMaps.wood; mat.bumpScale = .028; mat.roughness = .83; }
      if (leafPalette.has(color) && surfaceMaps.leaf) { mat.map = surfaceMaps.leaf; mat.bumpMap = surfaceMaps.leaf; mat.bumpScale = .014; mat.roughness = .88; }
      materials.set(key, mat);
    }
    return materials.get(key);
  }
  function geometry(type, ...args) {
    const key = `${type}:${args.join(',')}`;
    if (!geometries.has(key)) geometries.set(key, new THREE[type](...args));
    return geometries.get(key);
  }
  function mesh(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Mesh(geo, typeof mat === 'string' || typeof mat === 'number' ? material(mat) : mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const box = (p, color, x, y, z, sx, sy, sz) => mesh(p, geometry('BoxGeometry', 1, 1, 1), color, x, y, z, sx, sy, sz);
  const ball = (p, color, x, y, z, sx, sy = sx, sz = sx) => mesh(p, geometry('SphereGeometry', 1, 14, 10), color, x, y, z, sx, sy, sz);
  const cyl = (p, color, x, y, z, r, h, top = r, sides = 10) => mesh(p, geometry('CylinderGeometry', top, r, h, sides), color, x, y, z);
  function beam(parent, a, b, radius, color, radiusEnd = radius) {
    const delta = b.clone().sub(a);
    const m = mesh(parent, geometry('CylinderGeometry', radiusEnd, radius, 1, 8), color);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.y = delta.length();
    m.quaternion.setFromUnitVectors(v3(0, 1, 0), delta.normalize());
    return m;
  }
  function moveBeam(m, a, b) {
    const d = b.clone().sub(a);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.y = Math.max(0.0001, d.length());
    m.quaternion.setFromUnitVectors(v3(0, 1, 0), d.normalize());
  }
  function label(text, options = {}) {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 136;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    const background=ctx.createLinearGradient(0,0,640,0);
    background.addColorStop(0,'#102f2900');background.addColorStop(.10,'#102f29d9');background.addColorStop(.90,'#102f29d9');background.addColorStop(1,'#102f2900');
    ctx.fillStyle=background;ctx.beginPath();ctx.roundRect(14,26,612,82,18);ctx.fill();
    const accent=options.gold?'#e4c68b':'#bbd6c9';
    ctx.strokeStyle=accent;ctx.globalAlpha=.55;ctx.lineWidth=1.8;
    ctx.beginPath();ctx.moveTo(78,108);ctx.lineTo(562,108);ctx.stroke();ctx.globalAlpha=1;
    ctx.fillStyle=accent;ctx.beginPath();ctx.moveTo(48,58);ctx.lineTo(57,67);ctx.lineTo(48,76);ctx.lineTo(39,67);ctx.closePath();ctx.fill();
    ctx.textAlign='center';ctx.textBaseline='middle';
    let fontSize=options.small?40:46;
    ctx.font=`600 ${fontSize}px "Segoe UI", Arial, sans-serif`;
    const safeText=String(text||'').replace(/[\u0000-\u001f]/g,'').slice(0,42);
    while(ctx.measureText(safeText).width>510&&fontSize>25)ctx.font=`600 ${--fontSize}px "Segoe UI", Arial, sans-serif`;
    ctx.fillStyle=options.gold?'#fff0c9':'#f1f7f2';ctx.shadowColor='#061c15';ctx.shadowBlur=4;ctx.shadowOffsetY=2;
    ctx.fillText(safeText,330,68);ctx.shadowBlur=0;ctx.shadowOffsetY=0;
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.add(texture);
    const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: true });
    const s = new THREE.Sprite(mat);
    s.scale.set(options.width || 3.4, (options.width || 3.4) * 136 / 640, 1);
    s.userData.ownedTexture = texture;
    return s;
  }
  function destroyLabel(s) {
    if (!s) return;
    s.userData.ownedTexture?.dispose(); textures.delete(s.userData.ownedTexture);
    s.material?.dispose(); s.removeFromParent();
  }
  function batchMeshes(group, excluded = new Set()) {
    group.updateMatrixWorld(true);
    const inverse = group.matrixWorld.clone().invert();
    const buckets = new Map();
    function visit(node) {
      if (excluded.has(node) || !node.visible) return;
      if (node.isMesh && !node.isSprite && node.material?.isMeshStandardMaterial && !Array.isArray(node.material)) {
        const key = node.material.uuid;
        if (!buckets.has(key)) buckets.set(key, { material: node.material, nodes: [] });
        buckets.get(key).nodes.push(node);
      }
      for (const child of node.children) visit(child);
    }
    for (const child of group.children) visit(child);
    for (const { material: mat, nodes } of buckets.values()) {
      if (nodes.length < 2) continue;
      const positions = [], normals = [], uvs = [], colors=[];
      for (const node of nodes) {
        const g = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
        g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld));
        const pos = g.getAttribute('position'); const norm = g.getAttribute('normal'); const uv = g.getAttribute('uv');
        for (let i = 0; i < pos.count; i++) {
          positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
          normals.push(norm?.getX(i) || 0, norm?.getY(i) || 0, norm?.getZ(i) || 0);
          uvs.push(uv?.getX(i) || 0, uv?.getY(i) || 0);
          const color=g.getAttribute('color');colors.push(color?color.getX(i):1,color?color.getY(i):1,color?color.getZ(i):1);
        }
        g.dispose(); node.removeFromParent();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      if(mat.vertexColors)merged.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      merged.computeBoundingSphere();
      merged.userData.sceneBatch = true;
      geometries.set(`batch-${merged.uuid}`, merged);
      mesh(group, merged, mat);
    }
  }

  // Textured materials retain their colour in bright daylight. Fine grain is
  // painted once and shared; it is not an image pasted over the 3D scene.
  function surfaceTexture(kind, size = 512) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    if (kind === 'wood') {
      ctx.fillStyle = '#ebd6b2'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 600; i++) {
        const yy = hash(i + 203) * size;
        ctx.strokeStyle = `rgba(76,39,11,${.035 + hash(i) * .13})`;
        ctx.lineWidth = .4 + hash(i + 1) * 1.8; ctx.beginPath();
        for (let x = 0; x <= size; x += 12) {
          const y = yy + Math.sin(x * .017 + i) * (1 + hash(i + 4) * 5) + Math.sin(x * .043 + i * .4);
          if (!x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 8; i++) {
        const x = hash(i + 901) * size, y = hash(i + 313) * size;
        for (let r = 2; r < 13; r += 2) { ctx.strokeStyle = '#50331424'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y, r * 2.8, r * .55, .04, 0, TAU); ctx.stroke(); }
      }
    } else if (kind === 'grass') {
      ctx.fillStyle = '#c3c9ad'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 18000; i++) {
        const x = hash(i + 31) * size, y = hash(i + 89) * size;
        const bright = 75 + Math.round(hash(i + 53) * 135);
        ctx.strokeStyle = `rgba(${bright},${bright + 12},${Math.max(20, bright - 32)},${.18 + hash(i + 4) * .4})`;
        ctx.lineWidth = .5 + hash(i + 2); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + hash(i + 8) * 6 - 3, y - 2 - hash(i + 9) * 7); ctx.stroke();
      }
    } else if (kind === 'soil') {
      ctx.fillStyle = '#ddc7a3'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 12000; i++) {
        ctx.fillStyle = i % 3 ? '#75604528' : '#fff4cb45';
        const r = .3 + hash(i + 2) * 2; ctx.beginPath(); ctx.ellipse(hash(i) * size, hash(i + 27) * size, r * 1.4, r, hash(i + 1), 0, TAU); ctx.fill();
      }
    } else {
      ctx.fillStyle = '#ced7ba'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 2800; i++) {
        ctx.fillStyle = i % 2 ? '#526f3c65' : '#faffdd80';
        const x = hash(i) * size, y = hash(i + 8) * size;
        ctx.beginPath(); ctx.ellipse(x, y, 1 + hash(i + 1) * 6, 1 + hash(i + 2) * 2.5, hash(i + 3) * TAU, 0, TAU); ctx.fill();
      }
    }
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    textures.add(texture); return texture;
  }
  surfaceMaps.wood = surfaceTexture('wood');
  surfaceMaps.grass = surfaceTexture('grass'); surfaceMaps.grass.repeat.set(8, 150);
  surfaceMaps.soil = surfaceTexture('soil'); surfaceMaps.soil.repeat.set(2, 190);
  surfaceMaps.leaf = surfaceTexture('leaf');

  scene.add(new THREE.HemisphereLight(0xc2e8ff, 0x14301b, .79));
  const sun = new THREE.DirectionalLight(0xffefce, 3.05);
  sun.position.set(-35, 53, 32);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 42, bottom: -42, near: 1, far: 150 });
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.021;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xa5cfe4, .2);
  fill.position.set(30, 20, -40); scene.add(fill);

  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512; skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext('2d');
  const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0, '#479ac8'); skyGrad.addColorStop(0.45, '#b5d9e7'); skyGrad.addColorStop(0.62, '#b3d1d3'); skyGrad.addColorStop(1, '#173c27');
  skyCtx.fillStyle = skyGrad; skyCtx.fillRect(0, 0, 512, 256);
  skyCtx.fillStyle = '#fff2cc'; skyCtx.beginPath(); skyCtx.ellipse(165, 68, 42, 27, 0, 0, TAU); skyCtx.fill();
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(skyTexture);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = .28;
  skyTexture.dispose(); pmrem.dispose();

  const sky = new THREE.Mesh(new THREE.SphereGeometry(330, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 vDirection;
      float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),mix(hash2(i+vec2(0.,1.)),hash2(i+vec2(1.)),f.x),f.y);}
      void main(){vec3 d=normalize(vDirection);float h=max(0.,d.y);vec3 col=mix(vec3(.68,.86,.9),vec3(.16,.47,.7),pow(h,.65));vec2 uv=d.xz/max(.13,d.y+.22)*1.1;float n=noise(uv)*.55+noise(uv*2.)*.27+noise(uv*4.)*.13;float cloud=smoothstep(.53,.72,n)*smoothstep(.05,.22,h)*(1.-smoothstep(.65,.95,h));col=mix(col,vec3(.95,.96,.88),cloud*.65);gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // A curved mesh gives both the channel and the banks real depth and a shared
  // shoreline. Shader motion follows the river's longitudinal UV coordinate.
  function stripGeometry(xStart, xEnd, y, across = 12, along = 420) {
    const positions = [], uvs = [], indices = [];
    for (let j = 0; j <= along; j++) {
      const z = WORLD_MIN + j / along * (WORLD_MAX - WORLD_MIN);
      for (let i = 0; i <= across; i++) {
        const x = xStart + (xEnd - xStart) * i / across;
        const bankNoise = Math.abs(x) > 12 ? Math.sin(z * .19 + x * .2) * .26 : 0;
        // A continuous cross-section prevents a blue seam along the centre.
        const curvedX=Math.abs(x)<=RIVER_HALF?x*riverWidth(z)/RIVER_HALF:x+Math.sign(x)*(riverWidth(z)-RIVER_HALF);
        positions.push(riverX(z) + curvedX, y + bankNoise, z);
        uvs.push(i / across, j / along);
      }
    }
    for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      indices.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices); g.computeVertexNormals();
    geometries.set(`strip-${xStart}-${xEnd}`, g);
    return g;
  }
  const grassMaterial = material('#809078');
  grassMaterial.map = surfaceMaps.grass; grassMaterial.bumpMap = surfaceMaps.grass; grassMaterial.bumpScale = .12;
  const soilMaterial = material('#928b73');
  soilMaterial.map = surfaceMaps.soil; soilMaterial.bumpMap = surfaceMaps.soil; soilMaterial.bumpScale = .035;
  grassMaterial.vertexColors=true;
  for(const [start,end] of [[-95,-RIVER_HALF+.1],[RIVER_HALF-.1,95]]){
    const ground=stripGeometry(start,end,-.55,32),positions=ground.attributes.position,colors=[];
    for(let i=0;i<positions.count;i++){
      const x=positions.getX(i),z=positions.getZ(i);
      const patch=(Math.sin(x*.19+z*.11)+Math.sin(x*.41-z*.07))*.5;
      colors.push(.83+patch*.13,.88+patch*.10,.78+patch*.15);
    }
    ground.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));mesh(world,ground,grassMaterial);
  }
  mesh(world, stripGeometry(-RIVER_HALF-1.1, -RIVER_HALF+.1, -.34, 3), soilMaterial);
  mesh(world, stripGeometry(RIVER_HALF-.1, RIVER_HALF+1.1, -.34, 3), soilMaterial);
  const reflectionTarget = new THREE.WebGLRenderTarget(768, 768, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  const reflectionCamera = new THREE.PerspectiveCamera();
  const reflectionMatrix = new THREE.Matrix4();
  const reflectionBias = new THREE.Matrix4().set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, reflectionMap: { value: reflectionTarget.texture }, reflectionMatrix: { value: reflectionMatrix }, reflectionReady: { value: 0 }, sunDirection: { value: v3(-.45,.75,.4).normalize() } },
    vertexShader: `varying vec2 vUv; varying vec3 vWorld; varying vec4 vReflection; uniform float time; uniform mat4 reflectionMatrix;
      void main(){vUv=uv;vec3 p=position;p.y+=sin(p.z*.75+time*.9)*.038+sin(p.x*1.1+p.z*.31-time*1.2)*.025;vWorld=(modelMatrix*vec4(p,1.)).xyz;vReflection=reflectionMatrix*vec4(vWorld,1.);gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader: `varying vec2 vUv; varying vec3 vWorld; varying vec4 vReflection; uniform float time; uniform sampler2D reflectionMap; uniform float reflectionReady; uniform vec3 sunDirection;
      float hashWater(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float noiseWater(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hashWater(i),hashWater(i+vec2(1.,0.)),f.x),mix(hashWater(i+vec2(0.,1.)),hashWater(i+vec2(1.,1.)),f.x),f.y);} float wave(vec2 p){return (noiseWater(p*.9+vec2(time*.13,time*.09))-.5)*.034+(noiseWater(p*2.7+vec2(-time*.19,time*.14))-.5)*.012+sin(dot(p,vec2(.37,.56))+time*.65)*.006;}
      void main(){vec2 p=vWorld.xz;float h=wave(p);float hx=wave(p+vec2(.075,0.)),hz=wave(p+vec2(0.,.075));vec3 N=normalize(vec3((h-hx)*3.2,.13,(h-hz)*3.2));vec3 V=normalize(cameraPosition-vWorld);float fresnel=.08+.46*pow(1.-max(0.,dot(N,V)),3.);float bank=smoothstep(.30,.5,abs(vUv.x-.5));vec3 deep=vec3(.012,.14,.17),shallow=vec3(.09,.43,.34);vec3 col=mix(deep,shallow,bank*.58+.12+sin(p.y*.32+p.x*.61)*.035);vec2 reflectionUv=vReflection.xy/max(.001,vReflection.w);reflectionUv+=N.xz*.012;vec3 reflected=texture2D(reflectionMap,clamp(reflectionUv,vec2(.002),vec2(.998))).rgb;vec3 sky=vec3(.24,.48,.57);float insideReflection=step(.001,reflectionUv.x)*step(.001,reflectionUv.y)*step(reflectionUv.x,.999)*step(reflectionUv.y,.999);reflected=mix(sky,reflected,reflectionReady*insideReflection);col=mix(col,reflected,clamp(fresnel,.10,.52));vec3 H=normalize(sunDirection+V);float spec=pow(max(0.,dot(N,H)),160.);col+=vec3(1.1,.92,.65)*spec*.34;float coast=smoothstep(.465,.499,abs(vUv.x-.5));float lace=pow(max(0.,sin(p.y*2.6+p.x*.8+time*.8)),18.);col+=vec3(.28,.43,.30)*coast*lace*.35;float caustic=pow(max(0.,sin(p.x*2.8+p.y*.65+time*.7)*sin(p.y*3.1-p.x*.5-time*.45)),14.);col+=vec3(.10,.17,.12)*caustic*bank;gl_FragColor=vec4(col,.94-bank*.59);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide, transparent:true, depthWrite:false,
  });
  const naturalLandscape=createNaturalLandscape({world,riverX,riverWidth,renderer,bedGeometry:stripGeometry(-RIVER_HALF,RIVER_HALF,-.8,28)});
  const water = mesh(world, stripGeometry(-RIVER_HALF, RIVER_HALF, -.08, 25), waterMaterial);
  water.renderOrder=3;
  water.castShadow = false; water.receiveShadow = false;
  const riverSigns = createRiverSigns({ scene: world, renderer, riverX, riverWidth, bankHalf: RIVER_HALF });
  riverSigns.group.visible = true;
  camera.position.set(riverX(28) + 8, 48, 51);
  look.set(riverX(28), 0, 25);
  desiredPosition.copy(camera.position); desiredLook.copy(look); camera.lookAt(look);

  function dock(z, side, span = 5.6, breadth = 3.6) {
    const g = new THREE.Group();
    g.position.set(riverX(z) + side * (RIVER_HALF + .5), .27, z);
    const centerX = -side * span * .3;
    for (let i = 0; i < 9; i++) box(g, i % 2 ? '#90734c' : '#a08355', centerX, 0, (i - 4) * breadth / 9, span, .13, breadth / 10);
    for (const x of [-span * .35, span * .35]) for (const zz of [-breadth * .36, breadth * .36]) {
      cyl(g, '#68543a', centerX + x, -.5, zz, .15, 2.05);
      cyl(g, '#b59c63', centerX + x, .63, zz, .17, .2);
      const rope = mesh(g, geometry('TorusGeometry', .17, .025, 5, 10), '#b8a475', centerX + x, .45, zz); rope.rotation.x = Math.PI / 2;
    }
    const kitX = centerX + side * span * .28;
    const kitZ = breadth * .24;
    const bucketMaterial = material(z % 3 ? '#356a63' : '#97532f',.53,.15);
    const bucket = mesh(g,geometry('CylinderGeometry',.27,.21,.44,16,1,true),bucketMaterial,kitX,.28,kitZ); bucket.material.side=THREE.DoubleSide;
    const rim = mesh(g,geometry('TorusGeometry',.27,.025,6,18),'#d2ccb0',kitX,.51,kitZ);rim.rotation.x=Math.PI/2;
    const bucketWater = mesh(g,geometry('CircleGeometry',.245,18),material('#0a4a45',.25,.2),kitX,.43,kitZ);bucketWater.rotation.x=-Math.PI/2;
    const handle = mesh(g,geometry('TorusGeometry',.26,.016,5,14,Math.PI),'#b5bab0',kitX,.54,kitZ);handle.rotation.y=Math.PI/2;
    if(hash(z+side*13)>.35){
      const net = new THREE.Group();net.position.set(centerX+side*span*.2,.2,-breadth*.28);net.rotation.set(-.18,side*.5,.55*side);g.add(net);
      beam(net,v3(0,0,0),v3(0,.14,1.65),.036,'#776143');
      const hoop=mesh(net,geometry('TorusGeometry',.48,.025,6,20),'#afbaad',0,.12,1.85);hoop.rotation.x=Math.PI/2;
      const netMat=new THREE.MeshStandardMaterial({color:'#63766a',transparent:true,opacity:.55,wireframe:true,roughness:1});materials.set(`net-${z}-${side}`,netMat);
      const bag=mesh(net,geometry('ConeGeometry',.46,.65,12,5,true),netMat,0,-.13,1.85);bag.rotation.x=Math.PI;
    }
    if(hash(z+side*17)>.48){
      box(g,'#386052',kitX,.23,-kitZ,.72,.35,.5);
      box(g,'#c9d4c1',kitX,.43,-kitZ,.76,.08,.55);
      box(g,'#d8d4b0',kitX,.27,-kitZ+.26,.14,.1,.035);
    }
    world.add(g); return g;
  }
  // Anglers fish directly from the natural bank, without a row of service docks.

  function tree(x, z, s = 1, seed = 0) {
    const g = new THREE.Group(); g.position.set(x, -.3, z); g.scale.setScalar(s);
    const trunk = cyl(g, '#66513a', 0, 2.3, 0, .22, 5.1, .12);
    trunk.rotation.z = Math.sin(seed) * .08;
    beam(g, v3(0, 3.3, 0), v3(-1.7, 5, .2), .11, '#66513a', .05);
    beam(g, v3(0, 3.9, 0), v3(1.6, 5.4, -.3), .12, '#66513a', .04);
    const colors = ['#2f602a', '#3b712d', '#568037', '#234e29'];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + seed;
      const leafMat = material(colors[i % colors.length]); leafMat.map = surfaceMaps.leaf; leafMat.bumpMap = surfaceMaps.leaf; leafMat.bumpScale = .035;
      const crown = mesh(g, geometry('IcosahedronGeometry', 1, 2), leafMat, Math.cos(a) * 1.35, 5 + hash(i + seed) * 1.4, Math.sin(a) * 1.25, 1.7, 1.25, 1.65);
      crown.rotation.set(hash(i + seed) * .7, a, hash(i + seed + 29) * .4);
      for (let leaf = 0; leaf < 9; leaf++) {
        const b = leaf * 2.4 + a, r = 1.35 + hash(leaf + seed) * .3;
        const tip = mesh(g, geometry('SphereGeometry', 1, 7, 5), leafMat, Math.cos(a) * 1.35 + Math.cos(b) * r, 5 + hash(i + seed) * 1.4 + Math.sin(leaf + seed) * .7, Math.sin(a) * 1.25 + Math.sin(b) * r, .35, .095, .17);
        tip.rotation.set(.3, b, .3 * Math.sin(b));
      }
    }
    world.add(g); return g;
  }
  function bamboo(x, z, s = 1, seed = 0) {
    const g = new THREE.Group(); g.position.set(x, -.2, z); g.scale.setScalar(s);
    for (let i = 0; i < 5; i++) {
      const xx = (hash(seed + i) - .5) * 1.6;
      const zz = (hash(seed + i + 7) - .5) * 1.6;
      const h = 5 + hash(seed + i + 17) * 4;
      const stem = new THREE.Group(); stem.position.set(xx, 0, zz); stem.rotation.z = (hash(i + seed + 27) - .5) * .23;
      cyl(stem, '#69833f', 0, h / 2, 0, .095, h, .06, 7);
      for (let k = 1; k < h; k += 1.15) {
        cyl(stem, '#9aaa59', 0, k, 0, .11, .055, .11, 7);
        if (k > 2) {
          for (let n = 0; n < 3; n++) {
            const a = n * 2.1 + k;
            const leaf = ball(stem, n % 2 ? '#72994c' : '#46753c', Math.cos(a) * .8, k + .3, Math.sin(a) * .55, .95, .055, .2);
            leaf.rotation.z = Math.cos(a) * .4; leaf.rotation.y = a;
          }
        }
      }
      g.add(stem);
    }
    world.add(g); return g;
  }
  for (let i = 0; i < 69; i++) {
    const z = -115 + hash(i + 91) * 240;
    const side = i % 2 ? 1 : -1;
    const x = riverX(z) + side * (16 + hash(i + 121) * 27);
    if (i % 5 === 0) bamboo(x, z, .8 + hash(i) * .55, i);
    else tree(x, z, .75 + hash(i + 61) * .8, i);
  }
  // Continue the natural banks through every seat, including large LIVE rooms.
  for (let i=0;i<180;i++) {
    const z=-790+hash(i+1770)*700,side=i%2?1:-1;
    const x=riverX(z)+side*(riverWidth(z)+4+hash(i+1791)*18);
    if(i%7===0)bamboo(x,z,.7+hash(i+88)*.5,i+300);
    else tree(x,z,.6+hash(i+87)*.8,i+300);
    if(i%3===0)rock(riverX(z)+side*(riverWidth(z)+1.5),z,.5+hash(i)*.8,i+17);
  }
  // Tree lines and distant hills continue far beyond the playable bends, so
  // the drifting camera never discovers a straight rectangular map edge.
  for (let i = 0; i < 44; i++) {
    const z = i % 2 ? -145 - hash(i + 4) * 180 : 145 + hash(i + 9) * 180;
    const side = i % 3 ? 1 : -1;
    tree(riverX(z) + side * (15 + hash(i + 55) * 38), z, .8 + hash(i + 31) * 1.3, i + 81);
  }

  function hut(x, z, side, seed) {
    const g = new THREE.Group(); g.position.set(x, .05, z); g.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
    const wood = seed % 2 ? '#a88958' : '#bc9c69';
    for (let ix of [-2.1, 2.1]) for (let iz of [-1.9, 1.9]) cyl(g, '#66503b', ix, 1.2, iz, .14, 3.3);
    box(g, wood, 0, 1.05, 0, 5.4, .2, 4.8);
    box(g, '#c8b584', 0, 2.65, -.65, 4.5, 2.9, 2.9);
    for (let i = -2; i <= 2; i++) box(g, '#ac8e5b', i * .9, 2.65, .83, .045, 2.8, .06);
    box(g, '#584b35', 0, 2.25, .9, 1.25, 2.3, .12);
    for (let xx of [-1.5, 1.5]) {
      box(g, '#655940', xx, 2.7, .9, .85, .95, .12);
      box(g, '#ceb67a', xx, 2.7, 1, .065, .97, .1);
      box(g, '#ceb67a', xx, 2.7, 1, .87, .065, .1);
    }
    for (const sy of [-1, 1]) {
      const r = box(g, '#897147', 0, 4.5, sy * 1.2, 6.2, .25, 3.1); r.rotation.x = sy * .43;
      for (let k = 0; k < 12; k++) {
        const straw = box(g, k % 2 ? '#baa068' : '#a68b58', (k - 5.5) * .5, 4.62, sy * 1.2, .46, .12, 3.05); straw.rotation.x = sy * .43;
      }
    }
    for (let xx of [-2.6, 2.6]) cyl(g, '#7b6745', xx, 2.2, 2.15, .09, 2.9);
    beam(g, v3(-2.6, 3.6, 2.15), v3(2.6, 3.6, 2.15), .065, '#7b6745');
    const lantern = ball(g, '#dc793f', 1.8, 3.03, 2.14, .3, .43, .3);
    cyl(g, '#8c6736', 1.8, 3.45, 2.14, .2, .1);
    cyl(g, '#8c6736', 1.8, 2.61, 2.14, .2, .1);
    world.add(g); return g;
  }

  function bridge(z) {
    const g = new THREE.Group(); g.position.set(riverX(z), 0, z); g.rotation.y = -.07;
    const n = 29;
    for (let i = 0; i <= n; i++) {
      const x = (i / n - .5) * 31;
      const y = 2.3 + Math.cos(x / 31 * Math.PI) * 1.5;
      box(g, i % 2 ? '#9a7d50' : '#ad905d', x, y, 0, 1, .17, 3.5);
      if (i % 3 === 0) for (let zz of [-1.62, 1.62]) {
        cyl(g, '#8b7047', x, y + .66, zz, .09, 1.5);
        ball(g, '#bd9e63', x, y + 1.4, zz, .14);
      }
      if (i < n) {
        const nx = ((i + 1) / n - .5) * 31;
        const ny = 2.3 + Math.cos(nx / 31 * Math.PI) * 1.5;
        for (let zz of [-1.62, 1.62]) {
          beam(g, v3(x, y + 1.16, zz), v3(nx, ny + 1.16, zz), .065, '#b89961');
          beam(g, v3(x, y + .53, zz), v3(nx, ny + .53, zz), .055, '#a58a59');
        }
      }
    }
    for (let xx of [-10, -4, 4, 10]) for (let zz of [-1.35, 1.35]) {
      cyl(g, '#756443', xx, .75, zz, .22, 5.8);
      beam(g, v3(xx - 1.2, .1, zz), v3(xx + 1.2, 2.5, zz), .105, '#7c6746');
    }
    world.add(g);
  }
  // The natural banks stay open; only the three top anglers have pavilions.


  function rock(x, z, s, seed) {
    const m = mesh(world, geometry('DodecahedronGeometry', 1, 0), material(seed % 2 ? '#8d9478' : '#a4a387'), x, -.03, z, s, s * .58, s * .78);
    m.rotation.set(seed, seed * .3, seed * .1); return m;
  }
  for (let i = 0; i < 100; i++) {
    const z = -100 + hash(i + 311) * 210; const side = i % 2 ? -1 : 1;
    rock(riverX(z) + side * (11.8 + hash(i + 51) * 3), z, .35 + hash(i + 12) * .95, i);
  }
  // Reed clusters, tiny bank flowers, mooring ropes and baskets add detail at
  // water level so a close camera still has a grounded place to look at.
  const reedMaterial = material('#718249');
  for (let i = 0; i < 105; i++) {
    const z = -100 + hash(i + 421) * 210; const side = i % 2 ? -1 : 1;
    const x = riverX(z) + side * (riverWidth(z)-.15 + hash(i + 52) * .55);
    for (let j = 0; j < 4; j++) {
      const h = .38 + hash(i * 4 + j) * .65;
      const stem = cyl(world, reedMaterial, x + (hash(j + i) - .5) * .7, h * .5 - .1, z + (hash(j + i + 2) - .5) * .8, .025, h, .015, 5);
      stem.rotation.z = side * .08;
      if (j === 0) ball(world, '#9c7c4e', x, h - .03, z, .07, .25, .07);
    }
  }
  // Thin grass blades and flowers add a believable bank edge rather than a
  // single flat green plane. They are merged into the static world below.
  const bladePositions = [], bladeColors = [];
  const bladeShade = new THREE.Color();
  for (let i = 0; i < 1500; i++) {
    const z = -113 + hash(i + 3371) * 238, side = i % 2 ? 1 : -1;
    const x = riverX(z) + side * (12.3 + hash(i + 128) * 9.3);
    const a = hash(i + 72) * TAU, h = .18 + hash(i + 91) * .47, w = .025 + hash(i + 23) * .025;
    const dx = Math.cos(a) * w, dz = Math.sin(a) * w, bend = .08 + hash(i + 21) * .12;
    bladePositions.push(x-dx,-.36,z-dz, x+dx,-.36,z+dz, x+Math.cos(a+.7)*bend,h-.36,z+Math.sin(a+.7)*bend);
    bladeShade.set(i % 3 ? '#477b2c' : '#71953a');
    for (let k = 0; k < 3; k++) bladeColors.push(bladeShade.r, bladeShade.g, bladeShade.b);
  }
  const bladeGeo = new THREE.BufferGeometry(); bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(bladePositions,3)); bladeGeo.setAttribute('color',new THREE.Float32BufferAttribute(bladeColors,3)); bladeGeo.computeVertexNormals();
  geometries.set('river-grass-blades',bladeGeo);
  const bladeMat = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.95}); materials.set('grass-blades',bladeMat);
  const blades = mesh(world,bladeGeo,bladeMat); blades.castShadow=false;
  for (let i = 0; i < 38; i++) {
    const z = -98 + hash(i + 661) * 195, side = i % 2 ? -1 : 1;
    const x = riverX(z) + side * (12.9 + hash(i + 313) * 2);
    beam(world,v3(x,-.2,z),v3(x,.25,z),.012,'#396b28');
    for(let j=0;j<5;j++){const a=j*TAU/5;const petal=ball(world,i%3?'#efdb87':'#f2ecd4',x+Math.cos(a)*.09,.3,z+Math.sin(a)*.09,.085,.025,.055);petal.rotation.y=a;}
    ball(world,'#c69835',x,.32,z,.045,.025,.045);
  }

  function boat(z, side, luxury = false) {
    const g = new THREE.Group(); g.position.set(riverX(z) + side * 6.6, .08, z); g.rotation.y = side * .12;
    const hull = ball(g, luxury ? '#a4864b' : '#776449', 0, -.2, 0, 1.22, .42, 3.2);
    const inside = ball(g, luxury ? '#d5b76d' : '#a88e5e', 0, -.02, 0, 1.07, .19, 2.95);
    for (let zz of [-1.4, 0, 1.4]) box(g, '#b99a66', 0, .13, zz, 2, .12, .4);
    beam(g, v3(.8, .3, -1.8), v3(1.7, -.3, 1.8), .05, '#bca26a');
    world.add(g); animated.push({ kind: 'boat', group: g, phase: z }); return g;
  }


  const raftAnchors=createVipPavilions({world,riverX,mesh,geometry,material,box,cyl,beam,label,geometries});
  const recordRock = rock(riverX(29) + 9, 29, 2.4, 1);
  const recordLabel = label('KỶ LỤC DÒNG SÔNG', { gold: true, width: 4.8 }); recordLabel.position.set(riverX(29) + 9, 2.6, 29); world.add(recordLabel);
  const trophy = new THREE.Group(); trophy.position.set(riverX(29) + 9, 1.7, 29);
  cyl(trophy, material('#d7ba68', .35, .5), 0, .15, 0, .35, .28, .5);
  cyl(trophy, material('#d7ba68', .35, .5), 0, .6, 0, .12, .7);
  ball(trophy, material('#edcc7a', .3, .5), 0, 1.12, 0, .55, .35, .22);
  trophy.visible=false; recordLabel.visible=false; recordRock.visible=false;

  // Some distant hill silhouettes remain visible during a high wide shot.
  for (let i = 0; i < 18; i++) {
    const x = (i % 2 ? -1 : 1) * (60 + hash(i) * 45);
    const z = -120 + hash(i + 9) * 220;
    const m = mesh(world, geometry('SphereGeometry', 1, 36, 24), material(i % 2 ? '#426b54' : '#567c5b'), x, -8, z, 18 + hash(i) * 16, 16 + hash(i + 2) * 18, 26 + hash(i + 3) * 20); m.castShadow = false;
  }
  for(let i=0;i<14;i++){
    const z=(i%2?-1:1)*(160+hash(i+424)*150),side=i%3?-1:1;
    const hill=mesh(world,geometry('SphereGeometry',1,16,10),material(i%2?'#35594f':'#4d7361'),riverX(z)+side*(45+hash(i+388)*55),-8,z,30+hash(i+10)*30,22+hash(i+12)*30,40+hash(i+15)*40);hill.castShadow=false;
  }
  for(let i=0;i<180;i++){
    const z=-100+hash(i+717)*210,side=i%2?1:-1;
    const x=riverX(z)+side*(riverWidth(z)+2+hash(i+778)*7);
    const fern=new THREE.Group();fern.position.set(x,-.4,z);world.add(fern);
    for(let j=0;j<7;j++){
      const angle=j*2.399+i;
      const leaf=mesh(fern,geometry('SphereGeometry',1,8,5),material(j%2?'#3c733d':'#527f41'),Math.cos(angle)*.38,.28+hash(i+j)*.4,Math.sin(angle)*.38,.16,.035,.7);
      leaf.rotation.set(-.35,angle,.4);
    }
    if(i%4===0){const b=mesh(fern,geometry('DodecahedronGeometry',1,1),material('#67776b'),0,.15,0,1.1,.7,.9);b.rotation.y=i;}
    if(i%6===0)ball(fern,'#d4e0c3',.2,.55,.1,.10,.09,.1);
    if(i%3===0){
      const pad=mesh(world,geometry('CircleGeometry',.38,18),material('#467e51'),riverX(z)+side*(riverWidth(z)-.8),.015,z);pad.rotation.x=-Math.PI/2;
      if(i%9===0)ball(world,'#e6b6ca',pad.position.x,.08,z,.10,.08,.10);
    }
  }
  batchMeshes(world, new Set([water,riverSigns.group,naturalLandscape.group,...animated.map(x => x.group),...raftAnchors.flatMap(x => x.canopyNodes)]));

  function playerPosition(p,leaders) {
    const rank=(leaders?.weight||[]).findIndex(x=>x.id===p.id);
    if(rank>=0&&rank<3){const a=raftAnchors[rank];return{x:a.x,y:a.y,z:a.z,side:-1,rank};}
    const seat=Math.max(0,Number(p.seat)||0),side=seat%2?1:-1,row=Math.floor(seat/2);
    const z=seatZ(seat);
    return{x:riverX(z)+side*(riverWidth(z)+.55),y:-.30,z,side,rank:-1};
  }

  function createAngler(p) {
    const g = new THREE.Group(); world.add(g);
    const index = Math.max(0, Number(p.seat) || 0);
    const skin = material(index % 3 === 0 ? '#d69d6d' : index % 3 === 1 ? '#e6b987' : '#bf8c62');
    const shirt = material(shirtColors[index % shirtColors.length]);
    const trousers = material(index % 2 ? '#535954' : '#6b6253');
    const root = new THREE.Group(); g.add(root);
    // Local forward is +Z; the whole group turns to face the water.
    const stool = new THREE.Group(); root.add(stool); stool.visible=false;
    cyl(stool, '#b19662', 0, .72, -.1, .48, .14, .5);
    for (let x of [-.3, .3]) for (let z of [-.35, .2]) beam(stool, v3(x, .68, z), v3(x * 1.2, .05, z * 1.2), .055, '#776143');
    const torso = new THREE.Group(); torso.position.set(0, 1.14, -.05); root.add(torso);
    const body = ball(torso, shirt, 0, .3, 0, .44, .6, .28); body.rotation.x = -.13;
    cyl(torso, skin, 0, .86, .015, .15, .3);
    const head = new THREE.Group(); head.position.set(0, 1.14, .04); torso.add(head);
    ball(head, skin, 0, 0, 0, .34, .4, .32);
    for (let x of [-.33, .33]) ball(head, skin, x, -.005, 0, .075, .12, .08);
    ball(head, '#312b26', 0, .15, -.1, .345, .29, .27);
    for (let x of [-.123, .123]) {
      ball(head, '#f9f4df', x, .025, .285, .077, .09, .037);
      ball(head, '#302c23', x + .009, .02, .315, .035, .046, .022);
      const brow = box(head, '#42372a', x, .16, .29, .13, .035, .035); brow.rotation.z = x > 0 ? -.12 : .12;
    }
    ball(head, skin, 0, -.06, .32, .071, .08, .075);
    const mouth = ball(head, '#743d32', 0, -.2, .27, .095, .035, .027);
    if (index % 3 !== 1) {
      const brim = cyl(head, '#d4ba7d', 0, .32, 0, .62, .05, .62, 16);
      const hat = mesh(head, geometry('ConeGeometry', .6, .38, 16), '#d7be85', 0, .52, 0);
      cyl(head, '#9b8254', 0, .38, 0, .35, .055, .37, 14);
    } else {
      const cap = ball(head, '#606e6b', 0, .28, -.04, .37, .14, .33);
      box(head, '#798b79', 0, .25, .33, .45, .05, .25);
    }
    const legs = [];
    for (const side of [-1, 1]) {
      const hip = v3(side * .22, 1.05, -.02);
      const knee = v3(side * .28, .65, .53);
      const foot = v3(side * .29, .16, .65);
      legs.push(beam(root, hip, knee, .17, trousers));
      legs.push(beam(root, knee, foot, .13, trousers));
      legs.push(ball(root, '#443d31', side * .29, .12, .77, .18, .1, .28));
      legs.push(box(root, '#a99160', side * .29, .175, .78, .24, .045, .09));
    }
    const leftArm = beam(torso, v3(-.33, .65, .02), v3(-.35, .16, .53), .105, shirt);
    const leftForearm = beam(torso, v3(-.35, .16, .53), v3(-.09, .25, .87), .084, skin);
    const rightArm = beam(torso, v3(.33, .65, .02), v3(.41, .2, .47), .105, shirt);
    const rightForearm = beam(torso, v3(.41, .2, .47), v3(.14, .25, .82), .084, skin);
    ball(torso, skin, -.09, .25, .87, .11); ball(torso, skin, .14, .25, .82, .11);
    const rod = new THREE.Group(); rod.position.set(.02, 1.43, .72); root.add(rod);
    const rodMaterial = new THREE.MeshStandardMaterial({ color: rodColors[p.rodLevel || 0], metalness: .35, roughness: .35 });
    const segments = [],guides=[];
    for(let i=0;i<18;i++)segments.push(beam(rod,v3(),v3(0,.2,.3),.025*(1-i/20),rodMaterial,.025*(1-(i+1)/20)));
    // A wrapped rear grip, reel seat, spool and crank stay in the hands.
    beam(rod,v3(0,-.14,-.48),v3(0,.075,.24),.049,'#544331',.04);
    for(let i=0;i<8;i++){
      const wrap=mesh(rod,geometry('TorusGeometry',.047,.006,5,14),'#c5ad7f',0,-.125+i*.021,-.43+i*.071);
      wrap.rotation.x=-.29;
    }
    beam(rod,v3(.02,.02,.13),v3(.13,-.19,.13),.019,'#b7beb8');
    const reel=cyl(rod,'#333f43',.14,-.19,.14,.075,.11,.09,16);reel.rotation.z=Math.PI/2;
    const spool=mesh(rod,geometry('TorusGeometry',.08,.018,8,20),'#d7c092',.20,-.19,.14);spool.rotation.y=Math.PI/2;
    beam(reel,v3(0,0,0),v3(.12,.09,0),.014,'#aab8b3');
    ball(reel,'#3e4038',.13,.10,0,.035,.06,.035);
    for(const index of [3,6,9,12,15,17]){
      const ring=mesh(rod,geometry('TorusGeometry',.032-index*.0009,.005,5,12),'#d8d8bb');
      guides.push({index,ring});
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints([v3(), v3(), v3()]);
    const lineMaterial = new THREE.LineBasicMaterial({ color: '#dedfc1', transparent: true, opacity: .75 });
    const fishingLine = new THREE.Line(lineGeo, lineMaterial); root.add(fishingLine);
    const float = new THREE.Group(); float.position.set(.12, -.3, 5.4);
    cyl(float, '#f6efe0', 0, .04, 0, .055, .27, .035, 8);
    cyl(float, '#d66743', 0, .2, 0, .04, .14, .025, 8);
    root.add(float);
    const basket=cyl(root,'#9b8965',-.63,.18,-.22,.22,.35,.245,16);
    for(let k=0;k<5;k++){const ring=mesh(root,geometry('TorusGeometry',.224+k*.004,.012,5,16),'#635b42',-.63,.045+k*.073,-.22);ring.rotation.x=Math.PI/2;}
    const basketRim=mesh(root,geometry('TorusGeometry',.245,.022,6,18),'#c2b38a',-.63,.355,-.22);basketRim.rotation.x=Math.PI/2;
    const nameLabel = label(p.name || 'Cần thủ', { gold: p.rodLevel >= 4, width: 1.95 }); nameLabel.position.set(0, 2.65, 0); g.add(nameLabel);
    const upgradeRing = mesh(g, geometry('TorusGeometry', .8, .035, 5, 32), material(rodColors[p.rodLevel || 0], .4, .4), 0, .6, 0); upgradeRing.rotation.x = Math.PI / 2; upgradeRing.visible = false;
    const brokenPiece = beam(root, v3(0, 0, 0), v3(0, .6, 1.1), .025, rodMaterial, .012); brokenPiece.visible = false;
    const littleFish = new THREE.Group(); root.add(littleFish); littleFish.visible = false;
    ball(littleFish, material('#c3a75f', .45, .2), 0, 0, 0, .15, .24, .43);
    const littleTail = mesh(littleFish, geometry('ConeGeometry', .23, .3, 3), '#c9b36c', 0, 0, -.47, .25, 1, 1); littleTail.rotation.x = Math.PI / 2;
    ball(littleFish, '#262e28', .11, .09, .29, .035);
    batchMeshes(head, new Set([mouth]));
    batchMeshes(torso, new Set([head, mouth]));
    batchMeshes(root, new Set([torso, ...legs, rod, float, fishingLine, brokenPiece, littleFish]));
    const tipGlow=new THREE.Group();root.add(tipGlow);
    const haloMaterial=new THREE.SpriteMaterial({map:tipTexture,color:tipColors[p.rodLevel||0],transparent:true,opacity:.82,blending:THREE.AdditiveBlending,depthWrite:false});
    const halo=new THREE.Sprite(haloMaterial);halo.scale.setScalar(.65);tipGlow.add(halo);
    const tipCoreMaterial=new THREE.MeshBasicMaterial({color:tipColors[p.rodLevel||0]});
    const tipCore=new THREE.Mesh(geometry('SphereGeometry',.035,8,6),tipCoreMaterial);tipGlow.add(tipCore);
    let welcome=null;
    if(arrivals.has(p.id)&&elapsed-arrivals.get(p.id)<7){welcome=label('ĐÃ RA CÂU!',{gold:true,width:2.8});welcome.position.set(0,3.35,0);g.add(welcome);}
    const actor = { group: g, tipGlow,halo,haloMaterial,tipCoreMaterial,welcome, root, torso, head, mouth, oldBodyParts: [torso,...legs], rig: null, rod, rodMaterial, segments,guides, reel, spool, fishingLine, lineGeo, lineMaterial, float, brokenPiece, littleFish, rodTip: v3(), label: nameLabel, name: p.name, level: p.rodLevel, player: p, lastCoins: p.coins || 0, glowUntil: 0, ring: upgradeRing, position: null, side: 1, rank: -1 };
    attachDetailedCharacter(actor);
    return actor;
  }
  function attachDetailedCharacter(actor) {
    if (!characterLibrary || actor.rig) return;
    actor.rig = characterLibrary.create({ index: Math.max(0, Number(actor.player.seat) || 0) });
    actor.root.add(actor.rig.group);
    actor.rig.setOutfit?.(actor.level||0);
    for (const part of actor.oldBodyParts) part.visible = false;
    actor.rig.pose(1, elapsed, {});
  }
  function removeActor(a) {
    a.rig?.dispose();
    destroyLabel(a.label);
    a.group.traverse(node => {
      if (node.geometry?.userData.sceneBatch) {
        geometries.delete(`batch-${node.geometry.uuid}`); node.geometry.dispose();
      }
    });
    a.rodMaterial.dispose(); a.lineGeo.dispose(); a.lineMaterial.dispose();a.haloMaterial.dispose();a.tipCoreMaterial.dispose();if(a.welcome)destroyLabel(a.welcome);
    a.group.removeFromParent();
  }

  function createFish() {
    const group = new THREE.Group();
    const scaleCanvas=document.createElement('canvas');scaleCanvas.width=1024;scaleCanvas.height=512;
    const scaleCtx=scaleCanvas.getContext('2d');
    const sheen=scaleCtx.createLinearGradient(0,0,0,512);sheen.addColorStop(0,'#98702f');sheen.addColorStop(.35,'#e3bd69');sheen.addColorStop(.7,'#e7cc8d');sheen.addColorStop(1,'#fff0c5');scaleCtx.fillStyle=sheen;scaleCtx.fillRect(0,0,1024,512);
    for(let y=-1;y<16;y++)for(let x=-1;x<26;x++){
      const xx=x*43+(y%2)*21,yy=y*35;
      scaleCtx.strokeStyle='#70501878';scaleCtx.lineWidth=2.1;scaleCtx.beginPath();scaleCtx.arc(xx,yy,25,.06,Math.PI-.06);scaleCtx.stroke();
      scaleCtx.strokeStyle='#fff5c47d';scaleCtx.lineWidth=1.1;scaleCtx.beginPath();scaleCtx.arc(xx,yy-2,24,.2,Math.PI-.2);scaleCtx.stroke();
    }
    const scaleTexture=new THREE.CanvasTexture(scaleCanvas);scaleTexture.colorSpace=THREE.SRGBColorSpace;scaleTexture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());textures.add(scaleTexture);
    const gold = new THREE.MeshStandardMaterial({map:scaleTexture,bumpMap:scaleTexture,bumpScale:.012,color:'#fff0cc',roughness:.33,metalness:.23});materials.set('fish-scales',gold);
    const paleGold = material('#edbc59', .42, .18);
    const body = ball(group, gold, 0, 0, 0, .38, .59, 1.08);
    const belly = ball(group, '#ecd99f', 0, -.15, .1, .32, .4, .87);
    const tail = new THREE.Group(); tail.position.z = -1; group.add(tail);
    const tailShape = new THREE.Shape(); tailShape.moveTo(0,0);tailShape.quadraticCurveTo(-.35,.46,-.88,.7);tailShape.quadraticCurveTo(-.7,.23,-.6,0);tailShape.quadraticCurveTo(-.7,-.23,-.88,-.7);tailShape.quadraticCurveTo(-.35,-.46,0,0);
    const tailGeo = new THREE.ShapeGeometry(tailShape); geometries.set('fish-tail', tailGeo);
    const tailPositions=tailGeo.getAttribute('position');for(let i=0;i<tailPositions.count;i++)tailPositions.setXYZ(i,0,tailPositions.getY(i),tailPositions.getX(i));tailGeo.computeVertexNormals();
    const finMaterial=new THREE.MeshStandardMaterial({color:'#bb873c',roughness:.42,metalness:.12,side:THREE.DoubleSide});materials.set('fish-fins',finMaterial);
    const tailMesh = mesh(tail, tailGeo, finMaterial);
    for(let i=-3;i<=3;i++)beam(tail,v3(.005,0,0),v3(.005,i*.19,-.78+Math.abs(i)*-.02),.008,paleGold,.003);
    for (const side of [-1, 1]) {
      const fin = mesh(group, geometry('ConeGeometry', .34, .7, 3), paleGold, side * .35, -.04, .23, .35, 1, 1); fin.rotation.z = side * 1.05; fin.rotation.x = -.6;
      ball(group, '#f1d99c', side * .24, .17, .83, .10, .10, .07);
      ball(group, material('#17231d',.12,.1), side * .3, .18, .87, .049, .052, .036);
      ball(group, '#fff4d2', side*.327,.20,.886,.013,.015,.011);
      const gill=mesh(group,geometry('TorusGeometry',.27,.014,5,20,Math.PI*1.3),material('#91652d',.55,.12),side*.35,-.005,.51);gill.rotation.y=side*Math.PI/2;gill.rotation.z=-.6;
    }
    const mouth = mesh(group, geometry('TorusGeometry', .135, .045, 7, 14), paleGold, 0, -.03, 1); mouth.rotation.x = -.18;
    const dorsalShape=new THREE.Shape();dorsalShape.moveTo(.46,0);dorsalShape.quadraticCurveTo(.2,.42,-.21,.38);dorsalShape.lineTo(-.7,0);dorsalShape.lineTo(.46,0);
    const dorsalGeometry=new THREE.ShapeGeometry(dorsalShape);const dp=dorsalGeometry.getAttribute('position');for(let i=0;i<dp.count;i++)dp.setXYZ(i,0,dp.getY(i),dp.getX(i));dorsalGeometry.computeVertexNormals();geometries.set('fish-dorsal',dorsalGeometry);
    mesh(group,dorsalGeometry,finMaterial,0,.48,-.08);
    group.visible = false; world.add(group);
    return { group, tail };
  }
  const fishActor = createFish();
  // The underwater silhouette is intentionally rendered just beneath the
  // ripples. It is legible in jade water without revealing a fish's exact
  // colours before the catch. Fins and a separate moving tail make this an
  // animal swimming, rather than an oval hovering under the float.
  const shadowGroup = new THREE.Group(); world.add(shadowGroup); shadowGroup.renderOrder=2;
  const shadowShape = new THREE.Shape();
  shadowShape.moveTo(0, 1.2);
  shadowShape.bezierCurveTo(.31, 1.17, .49, .76, .42, .38);
  shadowShape.lineTo(.76, .05); shadowShape.lineTo(.45, .08);
  shadowShape.bezierCurveTo(.43, -.34, .2, -.73, .13, -.91);
  shadowShape.lineTo(-.13, -.91);
  shadowShape.bezierCurveTo(-.2, -.73, -.43, -.34, -.45, .08);
  shadowShape.lineTo(-.76, .05); shadowShape.lineTo(-.42, .38);
  shadowShape.bezierCurveTo(-.49, .76, -.31, 1.17, 0, 1.2);
  const shadowGeo = new THREE.ShapeGeometry(shadowShape); geometries.set('underwater-fish-shadow', shadowGeo);
  const shadowMaterial = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, opacity: { value: .48 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vWorld; varying vec2 vLocal;
      void main(){vLocal=position.xy;vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vWorld; varying vec2 vLocal; uniform float time; uniform float opacity;
      void main(){vec2 p=vWorld.xz;float a=sin(p.x*3.2+p.y*1.2+time*1.8);float b=sin(p.x*1.5-p.y*4.4-time*1.25);float c=sin(p.x*7.5+p.y*2.5+time*1.4);float flecks=pow(max(0.,a*b*c),12.);float softEdge=.45+.55*(1.-smoothstep(.18,.76,abs(vLocal.x)));vec3 col=vec3(.025,.095,.075)+vec3(.62,.72,.48)*flecks*.75;gl_FragColor=vec4(col,opacity*softEdge);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const fishShadow = mesh(shadowGroup, shadowGeo, shadowMaterial); fishShadow.rotation.x = -Math.PI / 2; fishShadow.castShadow = false;
  const shadowTail = new THREE.Group(); shadowTail.position.z = .88; shadowGroup.add(shadowTail);
  const tailShape = new THREE.Shape(); tailShape.moveTo(0, 0); tailShape.lineTo(.54, -.66); tailShape.quadraticCurveTo(0, -.42, -.54, -.66); tailShape.lineTo(0, 0);
  const shadowTailGeo = new THREE.ShapeGeometry(tailShape); geometries.set('underwater-tail-shadow', shadowTailGeo);
  const tailShadow = mesh(shadowTail, shadowTailGeo, shadowMaterial); tailShadow.rotation.x = -Math.PI / 2; tailShadow.castShadow = false;
  shadowGroup.visible = false;
  const ambientFish=[];
  const ambientMaterial=new THREE.MeshBasicMaterial({color:'#16434b',transparent:true,opacity:.34,depthWrite:false});
  for(let i=0;i<36;i++){
    const body=new THREE.Mesh(shadowGeo,ambientMaterial);body.rotation.x=-Math.PI/2;
    body.renderOrder=4;
    const g=new THREE.Group();g.add(body);
    const tail=new THREE.Mesh(shadowTailGeo,ambientMaterial);tail.rotation.x=-Math.PI/2;tail.position.z=.88;tail.renderOrder=4;g.add(tail);
    g.userData.tail=tail;world.add(g);g.scale.setScalar(.18+hash(i+444)*.28);ambientFish.push(g);
  }
  const splashParticles = [];
  const splashGroup = new THREE.Group(); world.add(splashGroup);
  const splashMat = new THREE.MeshBasicMaterial({ color: '#d6f3e4', transparent: true, opacity: .7, depthWrite: false });
  for (let i = 0; i < 34; i++) {
    const m = mesh(splashGroup, geometry('SphereGeometry', 1, 5, 4), splashMat, 0, 0, 0, .05, .1, .05); m.castShadow = false; m.visible = false;
    splashParticles.push(m);
  }
  const rings = [];
  for (let i = 0; i < 4; i++) {
    const ring = mesh(world, geometry('TorusGeometry', 1, .018, 4, 64), new THREE.MeshBasicMaterial({ color: '#d2e8c7', transparent: true, opacity: .35, depthWrite: false }), 0, .03, 0);
    ring.rotation.x = -Math.PI / 2; ring.visible = false; rings.push(ring);
  }

  function serverNow() { return state ? Number(state.now || Date.now()) + (performance.now() - stateReceived) : Date.now(); }
  function currentFocus() {
    const now = serverNow();
    if (state?.encounter && Number(state.encounter.fish?.rarity) >= 2) return { id: state.encounter.playerId, type: 'fight', data: state.encounter };
    if (state?.result && state.result.until > now && Number(state.result.fish?.rarity) >= 2) return { id: state.result.playerId, type: 'result', data: state.result };
    const smallCatch = (state?.encounter && Number(state.encounter.fish?.rarity) < 2) || (state?.result && state.result.until > now && Number(state.result.fish?.rarity) < 2);
    if (!smallCatch && state?.camera?.mode === 'follow' && (!state.camera.until || state.camera.until > now)) return { id: state.camera.playerId, type: 'find', data: state.camera };
    return null;
  }
  function update(next) {
    state = next; stateReceived = performance.now();
    riverSigns.update(state); riverSigns.group.visible=true;
    const focus = currentFocus();
    // A catch may change the ranking before its jump animation finishes.
    // Keep the physical seats and their signs unchanged through the whole
    // fight/result; adopt the latest podium only between cinematic shots.
    const freezeSeats = focus && (focus.type === 'fight' || focus.type === 'result');
    if (!freezeSeats || !seatedLeaders) {
      seatedLeaders = {
        ...state.leaders,
        weight: (state.leaders?.weight || []).map(p => ({ ...p })),
      };
    }
    const all = Array.isArray(state.players) ? state.players : [];
    const required = [focus?.id,state.camera?.ambient?.playerId, ...(seatedLeaders.weight || []).slice(0, 3).map(p => p.id)];
    let selected = nearestRiverPlayers(all,look.z,MAX_ACTORS,required);
    for (const id of required) {
      if (!id || selected.some(p => p.id === id)) continue;
      const p = all.find(p => p.id === id);
      if (p) { if (selected.length >= MAX_ACTORS) selected.pop(); selected.push(p); }
    }
    // Reserve a clear foreground for the featured angler. Nearby seats keep
    // unique positions; detailed rigs are selected around the moving camera.
    const focusPlayer = focus && all.find(p => p.id === focus.id);
    if (focusPlayer) {
      const spot = playerPosition(focusPlayer, seatedLeaders);
      selected = selected.filter(p => {
        if (p.id === focus.id) return true;
        const other = playerPosition(p, seatedLeaders);
        return Math.hypot(spot.x - other.x, spot.z - other.z) > 1.8;
      });
    }
    const ids = new Set(selected.map(p => p.id));
    for (const [id, a] of actors) if (!ids.has(id)) { removeActor(a); actors.delete(id); }
    for (const p of selected) {
      let a = actors.get(p.id);
      if (!a) { a = createAngler(p); actors.set(p.id, a); }
      const pos = playerPosition(p, seatedLeaders);
      if (!a.position || Math.abs(a.position.x - pos.x) > .1 || Math.abs(a.position.z - pos.z) > .1) {
        a.group.position.set(pos.x, pos.y, pos.z);
        a.group.rotation.y = pos.side === -1 ? Math.PI / 2 : -Math.PI / 2;
      }
      a.position = pos; a.side = pos.side; a.rank = pos.rank; a.player = p;
      if (a.name !== p.name || a.level !== p.rodLevel) {
        destroyLabel(a.label);
        a.label = label(p.name || 'Cần thủ', { gold: p.rodLevel >= 4 || pos.rank >= 0, width: 1.95 }); a.label.position.set(0, 2.65, 0); a.group.add(a.label);
        a.name = p.name; a.level = p.rodLevel;
        a.rodMaterial.color.set(rodColors[p.rodLevel || 0]);a.haloMaterial.color.set(tipColors[p.rodLevel||0]);a.tipCoreMaterial.color.set(tipColors[p.rodLevel||0]);a.rig?.setOutfit?.(p.rodLevel||0); a.ring.material = material(rodColors[p.rodLevel || 0], .4, .4);
      }
      if ((p.coins || 0) > a.lastCoins) a.glowUntil = elapsed + 3;
      a.lastCoins = p.coins || 0;
    }
    for (let i = 0; i < raftAnchors.length; i++) {
      const raft = raftAnchors[i]; const p = seatedLeaders.weight?.[i];
      const name = p?.name || 'ĐANG CHỜ CHỦ';
      if (raft.name !== name) {
        destroyLabel(raft.title); raft.title = label(`${raft.style.title} · +${raft.style.bonus}%`, { gold: i===0, width: 2.8 }); raft.title.position.set(0,3.05,0); raft.group.add(raft.title); raft.name = name;
      }
    }
    if (state.result?.id !== lastResultId) { lastResultId = state.result?.id || ''; }
  }

  function animateActor(a, dt, time, focus) {
    const arrivedAt=arrivals.get(a.player.id),walkAge=arrivedAt===undefined?99:time-arrivedAt;
    const walking=walkAge>=0&&walkAge<4.2;
    if(a.position){const target=a.position;if(walking){const remaining=1-ease(clamp(walkAge/4.2,0,1));a.group.position.set(target.x+target.side*.9*remaining,target.y+Math.abs(Math.sin(walkAge*8))*.055,target.z+6.5*remaining);a.group.rotation.y=Math.atan2(-target.side*.9,-6.5);}else{a.group.position.set(target.x,target.y,target.z);a.group.rotation.y=target.side===-1?Math.PI/2:-Math.PI/2;}}
    if(a.welcome&&walkAge>7){destroyLabel(a.welcome);a.welcome=null;arrivals.delete(a.player.id);}
    const isFocus = focus?.id === a.player.id;
    const fight = isFocus && focus.type === 'fight';
    const result = isFocus && focus.type === 'result';
    const miss = result && !focus.data.success;
    const success = result && focus.data.success;
    const brokenNow = !!(result && focus.data.broken);
    const repairing = Number(a.player.brokenUntil || 0) > serverNow();
    const localCatch = a.player.lastCatch;
    const localAge = localCatch ? (serverNow() - localCatch.at) / 1000 : 999;
    const localSuccess = !isFocus && localCatch?.success && localAge >= 0 && localAge < 2.5;
    const busy = fight || result;
    const phase = (a.player.seat || 0) * 1.7;
    const breath = Math.sin(time * 1.8 + phase) * .018;
    if (a.rig) {
      const hands = a.rig.pose(dt,time,{fight,success,miss,repairing,walking,seated:a.rank>=0&&!walking});
      if (hands?.leftHand && hands?.rightHand) {
        const grip = hands.leftHand.clone().add(hands.rightHand).multiplyScalar(.5);
        a.root.worldToLocal(grip); grip.z += .04;
        a.rod.position.lerp(grip, 1-Math.exp(-dt*15));
      }
    }
    const lean = fight ? -.12 + Math.sin(time * 7) * .04 : miss ? .22 : -.04;
    a.torso.rotation.x = THREE.MathUtils.damp(a.torso.rotation.x, repairing ? .23 + Math.sin(time * 4) * .05 : lean, 6, dt);
    a.torso.position.y = (fight || success ? 1.35 : 1.14) + breath;
    a.head.rotation.y = fight ? Math.sin(time * 2.7) * .07 : Math.sin(time * .45 + phase) * .09;
    a.mouth.scale.y = fight ? 2 : 1;
    a.root.rotation.x = miss ? Math.sin(Math.min(1, (serverNow() - focus.data.at) / 800) * Math.PI) * -.15 : 0;
    a.rod.rotation.x = fight ? -.22 + Math.sin(time * 5) * .035 : success || localSuccess ? -.3 : .12 + Math.sin(time + phase) * .015;
    a.reel.rotation.x = fight ? time * 9 : 0;
    const length = 4.8 + (a.level || 0) * .08;
    let previous = v3();
    const bend = fight ? .95 + Math.sin(time * 5) * .12 : .13;
    for (let i = 0; i < a.segments.length; i++) {
      const t = (i + 1) / a.segments.length;
      const p = v3(.015*t,length*.29*t-bend*t**3,length*.956*t);
      moveBeam(a.segments[i], previous, p); previous = p;
      a.segments[i].visible = !(brokenNow || repairing) || i < 9;
      const guide=a.guides.find(g=>g.index===i);
      if(guide){guide.ring.position.copy(p);guide.ring.position.y-=.025;guide.ring.quaternion.setFromUnitVectors(v3(0,0,1),v3(.015,length*.29-3*bend*t*t,length*.956).normalize());guide.ring.visible=a.segments[i].visible;}
    }
    a.rod.updateMatrixWorld();
    const tipWorld = a.rod.localToWorld(previous.clone());
    a.root.worldToLocal(tipWorld);
    a.rodTip.copy(tipWorld);
    a.tipGlow.position.copy(tipWorld);
    a.halo.scale.setScalar((.36+(a.level||0)*.095)*(1+Math.sin(time*(fight?13:3)+(a.player.seat||0))*(fight?.18:.08)));
    a.haloMaterial.opacity=fight?.98:.72;

    const fx = fight ? Math.sin(time * 4) * .65 : Math.sin(time + phase) * .055;
    const floatZ = fight ? 6.9 + Math.sin(time * 3.5) * .6 : 7.3;
    a.float.position.set(fx, -.46 + Math.sin(time * 2.3 + phase) * .035 - (fight ? .11 : 0), floatZ);
    a.float.rotation.x = Math.sin(time * 3 + phase) * (fight ? .8 : .1);
    const floatPoint = a.float.position.clone();
    const middle = tipWorld.clone().lerp(floatPoint, .5); middle.y -= fight ? .1 : .35;
    a.lineGeo.setFromPoints([tipWorld, middle, floatPoint]);
    a.lineGeo.attributes.position.needsUpdate = true;
    const actorDistance = Math.hypot(camera.position.x-a.group.position.x,camera.position.z-a.group.position.z);
    a.lineMaterial.opacity = fight ? .94 : .5;
    a.fishingLine.visible = !brokenNow && !repairing && (fight || actorDistance < 70);
    a.float.visible = !repairing;
    a.littleFish.visible = localSuccess;
    if (localSuccess) { a.littleFish.scale.setScalar(clamp((Number(localCatch.fish?.lengthCm)||30)/70,.15,1.4));a.littleFish.position.set(.12, 1.2 + Math.sin(localAge / 2.5 * Math.PI) * 1.2, 2); a.littleFish.rotation.set(localAge, 0, Math.sin(time * 15) * .15); }
    a.brokenPiece.visible = brokenNow && (serverNow() - focus.data.at) < 2300;
    if (a.brokenPiece.visible) {
      const age = clamp((serverNow() - focus.data.at) / 1000, 0, 2.3);
      a.brokenPiece.position.set(.2 + age * .5, 2.4 + age * 1.5 - age * age * 1.7, 2 + age * 1.1);
      a.brokenPiece.rotation.set(age * 3, age, age * 2);
    }
    const glowing = a.glowUntil > time;
    a.ring.visible = glowing;
    if (glowing) { a.ring.scale.setScalar(1 + Math.sin(time * 2.8) * .07); a.ring.rotation.z = time * .4; }
    // The fight HUD already names its angler. Suppress only that duplicated
    // world nameplate so it cannot cover the face or the main action banner.
    const nameScale = clamp(actorDistance / 28, .8, 1.35);
    a.label.scale.set(2.45 * nameScale, 2.45 * 136 / 640 * nameScale, 1);
    a.label.visible = state?.settings?.showNames !== false && cameraMode !== 'board' && !isFocus && actorDistance < 65;
    a.label.material.opacity = focus && !isFocus ? .62 : 1;
  }

  function updateCinematic(dt, time, focus) {
    const now = serverNow();
    const a = focus ? actors.get(focus.id) : null;
    if (a) {
      const pos = a.group.position;
      const side = a.side;
      const fight = focus.type === 'fight';
      const result = focus.type === 'result';
      const progress = fight ? clamp((now - focus.data.startedAt) / Math.max(1, focus.data.endsAt - focus.data.startedAt), 0, 1) : 0;
      cameraMode = focus.type;
      if (focus.type === 'find') {
        desiredPosition.set(pos.x-side*7.8,8.8,pos.z+12.5);
        desiredLook.set(pos.x-side*2.7,1.0,pos.z+.4);
      } else {
        const close = fight ? ease(clamp((progress - .25) / .6, 0, 1)) : 0;
        const fishPoint = fishPosition || v3(pos.x - side * 5.6, 0, pos.z + .4);
        const midX = (pos.x + fishPoint.x) * .5;
        const midZ = (pos.z + fishPoint.z) * .5;
        // The portrait viewport is narrow. A higher three-quarter shot keeps
        // the whole angler AND the swimming shadow in the free central band.
        const seed=hash(Number(String(focus.data.id||'').replace(/\D/g,''))+731),variant=Math.floor(seed*3);
        if(result){desiredPosition.set(midX+side*8.2,focus.data.success?6.8:10.3,midZ+12.8);}
        else if(variant===0){desiredPosition.set(midX+side*(9.4+Math.sin(progress*Math.PI)*1.5),14-close*6.2,midZ+17-close*4.2);}
        else if(variant===1){desiredPosition.set(midX-side*(8.8+Math.sin(progress*1.8)*1.3),8.2+Math.sin(progress*Math.PI)*2.2,midZ+13.8);}
        else{const angle=.4+progress*.7;desiredPosition.set(midX+side*Math.cos(angle)*10,10-progress*2,midZ+12+Math.sin(angle)*4);}
        desiredLook.set(midX, result && focus.data.success ? .55 : .15, midZ);
      }
    } else {
      cameraMode=state?.camera?.mode==='wide'?'wide':'tour';
      if(state?.settings?.autoCamera!==false)tourTime+=dt*(Number(state?.settings?.cameraSpeed)||1);
      const z=riverTourZ(state?.players,tourTime);
      // Frame the bend's two banks, rather than centring only the channel
      // at one Z and cropping the opposite row of anglers on a tight turn.
      const bendSamples=[z-14,z,z+14];
      const left=Math.min(...bendSamples.map(v=>riverX(v)-riverWidth(v)-1));
      const right=Math.max(...bendSamples.map(v=>riverX(v)+riverWidth(v)+1));
      const centerX=(left+right)/2,halfSpan=(right-left)/2;
      const distance=halfSpan/(Math.tan(46*Math.PI/360)*(9/16)*.92);
      const height=clamp(Math.sqrt(Math.max(0,distance*distance-900)),38,49);
      desiredPosition.set(centerX,cameraMode==='wide'?Math.max(52,height):height,z+30);
      desiredLook.set(centerX,0,z-3);
      const shot=state?.camera?.ambient;
      if(shot&&shot.until>now&&state?.camera?.mode==='tour'){
        cameraMode=shot.kind;
        const subject=actors.get(shot.playerId),progress=clamp((now-shot.startedAt)/(shot.until-shot.startedAt),0,1);
        if(shot.kind==='arrival'&&subject){const p=subject.group.position;desiredPosition.set(p.x-subject.side*6.5,13.5,p.z+14);desiredLook.set(p.x,1.1,p.z);}
        else if((shot.kind==='top'||shot.kind==='vip')&&subject){const p=subject.group.position;desiredPosition.set(p.x+7+Math.sin(progress*.7)*2,18,p.z+18);desiredLook.set(p.x,1.8,p.z-1);}
        else if(shot.kind==='signs'){
          const signs=riverSigns.getAnchors().filter(b=>b.group.visible).sort((a,b)=>Math.abs(a.z-look.z)-Math.abs(b.z-look.z));
          const sign=signs[0];if(sign){desiredPosition.set(sign.x+2.1,8.1,sign.z+12);desiredLook.set(sign.x,sign.y,sign.z);}
        }
        else if(shot.kind==='bank'){desiredPosition.set(riverX(z)+1,29,z+27);desiredLook.set(riverX(z)-4,0,z-2);}
        else if(shot.kind==='water'){desiredPosition.set(riverX(z)+5,25,z+23);desiredLook.set(riverX(z)+2,-.1,z-1);}
        else{desiredPosition.set(riverX(z)+Math.sin(progress*.8)*4,shot.kind==='room'?60:51,z+38);desiredLook.set(riverX(z)-3,0,z-4);}
      }
    }

    const speed = a ? (focus.type === 'find' ? 2.1 : 2.3) : cameraMode === 'signs' ? 1.15 : ['arrival','top','vip'].includes(cameraMode)?1.5:.7;
    const smoothing = 1 - Math.exp(-Math.min(dt, .1) * speed * (Number(state?.settings?.cameraSpeed) || 1));
    camera.position.lerp(desiredPosition, smoothing);
    look.lerp(desiredLook, smoothing);
    const targetFov = a && focus.type !== 'find' ? 51 : 46;
    const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 3.5, dt);
    if (Math.abs(nextFov - camera.fov) > .005) { camera.fov = nextFov; camera.updateProjectionMatrix(); }
    camera.lookAt(look);
    camera.updateMatrixWorld();
    // Following shadow volume keeps close shots lit without a huge blurry map.
    sun.position.set(look.x - 35, 53, look.z + 32);
    sun.target.position.set(look.x, 0, look.z);
  }

  function animateFish(time, focus) {
    const a = focus ? actors.get(focus.id) : null;
    fishActor.group.visible = false;
    shadowGroup.visible = false;
    fishPosition = null;
    for (const p of splashParticles) p.visible = false;
    for (const r of rings) r.visible = false;
    if (!a || !['fight', 'result'].includes(focus.type)) return;
    const p = a.group.position;
    const fish = focus.data.fish || {};
    const target = v3(p.x - a.side * 5.6, -.04, p.z + .4);
    const size = clamp((Number(fish.lengthCm)||Number(fish.maxCm)||80)/285, .10, 1.1);
    fishActor.group.scale.setScalar(size);
    fishActor.tail.rotation.y = Math.sin(time * 10) * .32;
    let y = -.72;
    let jump = 0;
    if (focus.type === 'fight') {
      y += Math.sin(time * 4) * .13;
      const speed = 2.8 / Math.sqrt(size);
      target.x += Math.sin(time * speed) * (.65 + size * .32);
      target.z += Math.cos(time * speed * .73) * (.7 + size * .36);
      const vx = Math.cos(time * speed) * speed * (.65 + size * .32);
      const vz = -Math.sin(time * speed * .73) * speed * .73 * (.7 + size * .36);
      const direction = Math.atan2(vx, vz);
      fishActor.group.rotation.set(.1, direction, .07);
      shadowGroup.position.set(target.x, -.19, target.z);
      shadowGroup.rotation.y = direction + Math.PI;
      shadowGroup.scale.set(size, 1, size);
      shadowTail.rotation.y = Math.sin(time * speed * 3) * .34;
      shadowMaterial.uniforms.opacity.value = .48 + Math.sin(time * speed) * .025;
      shadowMaterial.uniforms.time.value = time;
      shadowGroup.visible = true;
      const floatWorld = target.clone(); floatWorld.y = .02;
      a.root.worldToLocal(floatWorld);
      a.float.position.copy(floatWorld);
      const middle = a.rodTip.clone().lerp(floatWorld, .5); middle.y -= .04;
      a.lineGeo.setFromPoints([a.rodTip, middle, floatWorld]);
      a.lineGeo.attributes.position.needsUpdate = true;
    } else {
      const age = (serverNow() - focus.data.at) / 1000;
      if (focus.data.success) {
        jump = Math.sin(clamp(age / 2.5, 0, 1) * Math.PI);
        y = -.3 + jump * (2.4 + size * .4);
        fishActor.group.rotation.set(.25, -a.side * Math.PI / 2 + age * .4, Math.sin(age * 3) * .22);
        target.x += a.side * Math.min(age / 3, 1) * 2;
      } else {
        y = -.45 - Math.min(age, 2) * .7;
        target.z -= age * 2;
        fishActor.group.rotation.set(-.2, -a.side * Math.PI / 2, 0);
      }
    }
    fishActor.group.position.set(target.x, y, target.z);
    fishPosition = v3(target.x, Math.max(0, y), target.z);
    fishActor.group.visible = focus.type === 'result' && y > -1.6;
    const burstAge = focus.type === 'result' ? (serverNow()-focus.data.at)/1000 : (time*.72)%1.7;
    for (let i = 0; i < rings.length; i++) {
      const phase = ((time * .42 + i / rings.length) % 1);
      const r = rings[i]; r.visible = true; r.position.set(target.x, .025 + i * .002, target.z); r.scale.set(.45+phase*(2+size*.6),.45+phase*(2+size*.6),1); r.material.opacity = (1-phase)*.27;
    }
    for (let i = 0; i < splashParticles.length; i++) {
      const particle = splashParticles[i];
      const age=burstAge-hash(i+1)*.18;
      const angle=i*2.399;
      const velocity=1+hash(i+63)*1.8;
      const height=focus.type==='result'?(2.6+hash(i+3)*2):(1.5+hash(i+3)*1.5);
      const py=.04+height*age-4.9*age*age;
      particle.visible=age>0&&age<1.15&&py>0;
      if(!particle.visible)continue;
      particle.position.set(target.x+Math.cos(angle)*velocity*age,py,target.z+Math.sin(angle)*velocity*age*.8);
      const radius=.018+hash(i+9)*.025;
      particle.scale.set(radius, radius*(1.3+Math.abs(height-9.8*age)*.22),radius);
      particle.lookAt(camera.position);
    }
  }

  function resize(w, h) {
    width = Math.max(1, w); height = Math.max(1, h);
    renderer.setSize(width, height, false);
    const portraitWidth = Math.min(width, height * 9 / 16);
    const portraitHeight = portraitWidth * 16 / 9;
    viewport = { x: (width - portraitWidth) / 2, y: (height - portraitHeight) / 2, width: portraitWidth, height: portraitHeight };
    camera.aspect = 9 / 16; camera.updateProjectionMatrix();
  }
  function reflectWater() {
    if (quality === 'low') { waterMaterial.uniforms.reflectionReady.value = 0; return; }
    const stride = quality === 'high' ? 2 : 4;
    if (renderFrame % stride && waterMaterial.uniforms.reflectionReady.value) return;
    reflectionCamera.copy(camera);
    reflectionCamera.position.y = -.16 - camera.position.y;
    reflectionCamera.up.set(0,-1,0);
    reflectionCamera.lookAt(look.x,-.16-look.y,look.z);
    reflectionCamera.updateMatrixWorld();
    reflectionCamera.matrixWorldInverse.copy(reflectionCamera.matrixWorld).invert();
    reflectionMatrix.copy(reflectionBias).multiply(reflectionCamera.projectionMatrix).multiply(reflectionCamera.matrixWorldInverse);
    const target = renderer.getRenderTarget();
    const shadowUpdate = renderer.shadowMap.autoUpdate;
    const shadowVisible = shadowGroup.visible;
    const unreflected=[...actors.values()].flatMap(a=>[a.label,a.fishingLine,a.tipGlow,a.welcome]).concat(raftAnchors.map(r=>r.title)).filter(n=>n?.visible);
    for(const node of unreflected)node.visible=false;
    water.visible = false; shadowGroup.visible = false;
    sky.position.copy(reflectionCamera.position);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(reflectionTarget);
    renderer.setScissorTest(false);renderer.setViewport(0,0,768,768);
    renderer.clear();renderer.render(scene,reflectionCamera);
    renderer.setRenderTarget(target);
    for(const node of unreflected)node.visible=true;
    renderer.shadowMap.autoUpdate = shadowUpdate;
    water.visible = true;shadowGroup.visible = shadowVisible;
    sky.position.copy(camera.position);
    waterMaterial.uniforms.reflectionReady.value = 1;
  }
  function tick(dt, time) {
    if (disposed) return;
    dt = Math.min(Number(dt) || 0, .1); elapsed = Number(time) || 0;
    const focus = currentFocus();
    const focusedActor = focus && actors.get(focus.id);
    const raftCloseup = focusedActor && focusedActor.rank >= 0 && ['fight', 'result'].includes(focus.type);
    for (const raft of raftAnchors) {
      raft.title.visible = !focus && cameraMode !== 'board';
      for (const part of raft.canopyNodes) part.visible = !(raftCloseup && focusedActor.rank === raft.rank);
    }
    waterMaterial.uniforms.time.value = elapsed;
    recordLabel.visible=false;
    for (const a of actors.values()) animateActor(a, dt, elapsed, focus);
    for (const item of animated) { item.group.position.y = .08 + Math.sin(elapsed * 1.4 + item.phase) * .025; item.group.rotation.z = Math.sin(elapsed * .9 + item.phase) * .01; }
    animateFish(elapsed, focus);
    // Small schools travel through the currently occupied bend, including
    // far downstream seats. Their silhouettes stay readable beneath ripples.
    ambientFish.forEach((g,i)=>{
      const school=Math.floor(i/4),firstCell=Math.floor((look.z-54)/12);
      const cell=firstCell+((school-firstCell)%9+9)%9,phase=elapsed*.13+hash(cell+91)*TAU;
      const z=cell*12+Math.sin(phase*.45)*3+(hash(i+451)-.5)*3.2;
      const x=riverX(z)+Math.sin(phase)*(riverWidth(z)-2.2)+(hash(i+782)-.5)*1.3;
      g.position.set(x,-.4-hash(i+99)*.55,z);g.rotation.y=Math.atan2(Math.cos(phase)*.7,1)+Math.sin(elapsed*.9+i)*.09;
      g.userData.tail.rotation.z=Math.sin(elapsed*7+i)*.24;
      g.visible=!focus||Math.hypot(x-(fishPosition?.x||0),z-(fishPosition?.z||0))>3.2;
    });
    updateCinematic(dt, elapsed, focus);
    naturalLandscape.tick(camera,[...actors.values()].filter(a=>a.group.position.distanceTo(camera.position)<70),dt);
    riverSigns.tick(camera,focus,elapsed,dt);
    sky.position.copy(camera.position);
    renderFrame++;
    reflectWater();
    renderer.setScissorTest(false); renderer.setViewport(0, 0, width, height); renderer.setClearColor(0x081816, 1); renderer.clear();
    renderer.setScissor(viewport.x, viewport.y, viewport.width, viewport.height); renderer.setViewport(viewport.x, viewport.y, viewport.width, viewport.height); renderer.setScissorTest(true);
    renderer.render(scene, camera);
    riverSigns.renderForeground(renderer);
  }
  function dispose() {
    disposed = true;
    for (const a of actors.values()) removeActor(a);
    actors.clear();
    for (const t of textures) t.dispose();
    for (const m of materials.values()) m.dispose();
    for (const g of geometries.values()) g.dispose();
    for (const r of rings) r.material.dispose();
    riverSigns.dispose();naturalLandscape.dispose();characterLibrary?.dispose?.();
    sky.geometry.dispose();sky.material.dispose();reflectionTarget.dispose();
    ambientMaterial.dispose(); waterMaterial.dispose(); splashMat.dispose(); shadowMaterial.dispose(); envTarget.dispose(); renderer.dispose();
  }
  resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  return {
    update, tick, resize, dispose,
    event(event){if(event.kind==='join'){arrivals.set(event.playerId,elapsed);if(arrivals.size>400)arrivals.delete(arrivals.keys().next().value);}},
    getCameraMode(){return cameraMode;},
    setQuality(value) { quality=value;renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, value === 'low' ? 1 : value === 'high' ? 2 : 1.5)); renderer.shadowMap.enabled = value !== 'low'; resize(width, height); },
    getDebug() {
      const project = point => { const p = point.clone().project(camera); return { x: Math.round((p.x + 1) * 540), y: Math.round((1 - p.y) * 960), inFrame: Math.abs(p.x) < 1 && Math.abs(p.y) < 1 }; };
      const focus = currentFocus(); const actor = focus && actors.get(focus.id);
      const nearbySign=riverSigns.getAnchors().map(anchor=>({...anchor,distance:camera.position.distanceTo(v3(anchor.x,anchor.y,anchor.z))})).sort((a,b)=>a.distance-b.distance)[0];
      return { actors: actors.size, riggedActors:[...actors.values()].filter(actor=>actor.rig).length, characterStatus:canvas.dataset.characterStatus, cameraMode, viewport: { ...viewport }, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, reflection:waterMaterial.uniforms.reflectionReady.value===1, nearestSign:nearbySign&&{type:nearbySign.type,distance:+nearbySign.distance.toFixed(1),screen:project(v3(nearbySign.x,nearbySign.y,nearbySign.z))},camera: camera.position.toArray().map(n => +n.toFixed(2)), target: look.toArray().map(n => +n.toFixed(2)), fishScreen: fishPosition && project(fishPosition), actorScreen: actor && project(actor.group.position.clone().add(v3(0, 1.6, 0))), fov: +camera.fov.toFixed(1) };
    },
  };
}



