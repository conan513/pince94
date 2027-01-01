import * as THREE from 'three';

export interface WindowVolumetricSpec {
  position: THREE.Vector3;
  rotY: number;
  width: number;
  height: number;
  isHero: boolean;
}

export interface LampVolumetricSpec {
  position: THREE.Vector3;
  color: number;
  baseIntensity: number;
}

export interface BunkerAtmosphereUpdate {
  time: number;
  dt: number;
  cameraPos: THREE.Vector3;
  playerPos: THREE.Vector3;
  playerVel: THREE.Vector3;
  flashPos: THREE.Vector3;
  flashDir: THREE.Vector3;
  flashOn: boolean;
  muzzlePos: THREE.Vector3;
  muzzleIntensity: number;
  ventilationLevel: number;
  generatorLevel: number;
  lampIntensities: number[];
  dustEnabled: boolean;
  daylightShaftColor: THREE.Color;
  daylightShaftScale: number;
  daylightDustColor: THREE.Color;
  sunOffsetX: number;
  sunReachZ: number;
}

export interface BunkerAtmosphere {
  root: THREE.Group;
  dustPoints: THREE.Points;
  flashlightCone: THREE.Mesh;
  spawnDustBurst: (
    origin: THREE.Vector3,
    normal: THREE.Vector3 | null,
    count: number,
    size?: number,
    speed?: number,
    colorHex?: number,
    opacity?: number,
    lifeMin?: number,
    lifeMax?: number,
    driftUp?: number,
  ) => void;
  spawnGritBurst: (
    origin: THREE.Vector3,
    normal: THREE.Vector3 | null,
    count: number,
    speed?: number,
    gravity?: number,
    lifeMin?: number,
    lifeMax?: number,
  ) => void;
  update: (state: BunkerAtmosphereUpdate) => void;
  dispose: () => void;
}

interface DustPuff {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseColor: THREE.Color;
  baseOpacity: number;
  rotSpeed: number;
  driftUp: number;
  active: boolean;
}

const SHARED_NOISE_GLSL = /* glsl */ `
  float h21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = h21(i);
    float b = h21(i + vec2(1.0, 0.0));
    float c = h21(i + vec2(0.0, 1.0));
    float d = h21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm3(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.04 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }
`;

function buildCloudPuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const lobes = [
    { x: 0.5, y: 0.5, r: 0.42, a: 0.50 },
    { x: 0.35, y: 0.43, r: 0.28, a: 0.30 },
    { x: 0.64, y: 0.47, r: 0.30, a: 0.28 },
    { x: 0.47, y: 0.35, r: 0.25, a: 0.23 },
    { x: 0.55, y: 0.62, r: 0.27, a: 0.22 },
    { x: 0.41, y: 0.60, r: 0.23, a: 0.19 },
  ];
  for (const l of lobes) {
    const cx = l.x * size;
    const cy = l.y * size;
    const rad = l.r * size;
    const grad = ctx.createRadialGradient(cx, cy, rad * 0.06, cx, cy, rad);
    grad.addColorStop(0.0, `rgba(246, 242, 232, ${l.a})`);
    grad.addColorStop(0.45, `rgba(222, 218, 210, ${l.a * 0.48})`);
    grad.addColorStop(1.0, 'rgba(202, 200, 194, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildBunkerAtmosphere(
  windows: WindowVolumetricSpec[],
  lamps: LampVolumetricSpec[],
): BunkerAtmosphere {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const root = new THREE.Group();
  root.name = 'bunker_atmosphere';

  const maxWin = 4;
  const maxLamp = 6;
  const winPosArr: THREE.Vector3[] = [];
  const winDirArr: THREE.Vector3[] = [];
  for (let i = 0; i < maxWin; i++) {
    const w = windows[i];
    if (w) {
      winPosArr.push(w.position.clone());
      const dir = new THREE.Vector3(0, -2.75, 5.4).normalize();
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), w.rotY);
      winDirArr.push(dir);
    } else {
      winPosArr.push(new THREE.Vector3(0, -100, 0));
      winDirArr.push(new THREE.Vector3(0, -1, 0));
    }
  }
  const lampPosArr: THREE.Vector3[] = [];
  const lampColArr: THREE.Color[] = [];
  for (let i = 0; i < maxLamp; i++) {
    const l = lamps[i];
    if (l) {
      lampPosArr.push(l.position.clone());
      lampColArr.push(new THREE.Color(l.color));
    } else {
      lampPosArr.push(new THREE.Vector3(0, -100, 0));
      lampColArr.push(new THREE.Color(0x000000));
    }
  }
  const lampPowerArr = new Array(maxLamp).fill(1.0);

  // ================= 1. VOLUMETRIC WINDOW LIGHT SHAFTS & GOD-RAYS =================
  const shaftMats: THREE.ShaderMaterial[] = [];
  const coreMats: THREE.ShaderMaterial[] = [];
  const barMats: THREE.ShaderMaterial[] = [];
  const haloMats: THREE.ShaderMaterial[] = [];
  const beamEntries: {
    rotY: number;
    isHero: boolean;
    beamMesh: THREE.Mesh;
    coreMesh: THREE.Mesh;
    sheetA: THREE.Mesh;
    sheetB: THREE.Mesh;
    baseWidth: number;
    baseHeight: number;
  }[] = [];

  const beamGeo = track(new THREE.CylinderGeometry(0.46, 1.32, 1.0, 28, 1, true));
  beamGeo.translate(0, -0.5, 0);

  const barSheetGeo = track(new THREE.PlaneGeometry(1.0, 1.0, 1, 1));
  barSheetGeo.translate(0, -0.5, 0);

  const haloGeo = track(new THREE.PlaneGeometry(1.0, 1.0));

  for (let i = 0; i < windows.length; i++) {
    const win = windows[i];
    const wg = new THREE.Group();
    wg.position.copy(win.position);
    wg.rotation.y = win.rotY;

    const targetVec = new THREE.Vector3(0, -2.75, 5.4);
    const beamLen = 6.2;
    const beamDir = targetVec.clone().normalize();
    const beamQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), beamDir);

    const shaftMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uHaze: { value: 1.0 },
          uOpacity: { value: win.isHero ? 0.34 : 0.24 },
          uColor: { value: new THREE.Color(0xdbe8f5) },
          uSeed: { value: i * 4.31 + 1.2 },
          uCameraPos: { value: new THREE.Vector3() },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uHaze;
          uniform float uOpacity;
          uniform vec3 uColor;
          uniform float uSeed;
          uniform vec3 uCameraPos;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          ${SHARED_NOISE_GLSL}

          void main() {
            float along = 1.0 - vUv.y;
            // Tight entry fade so shafts visually erupt straight from the window glass pane!
            float entryFade = smoothstep(0.0, 0.045, along);
            float distFade = pow(clamp(1.0 - along, 0.0, 1.0), 1.48);

            vec3 V = normalize(uCameraPos - vWorldPos);
            vec3 N = normalize(vWorldNormal);
            float ndv = abs(dot(N, V));
            float edgeFade = pow(clamp(ndv, 0.0, 1.0), 1.65);

            float camFade = smoothstep(0.45, 2.0, length(uCameraPos - vWorldPos));

            // Keep soft clip ONLY against the ceiling beams and adjacent red brick partition wall
            float ceilClip = smoothstep(3.52, 3.08, vWorldPos.y);
            float brickFade = vWorldPos.x < -5.8 ? smoothstep(3.75, 2.75, vWorldPos.z) : 1.0;
            float floorFade = smoothstep(-0.08, 0.35, vWorldPos.y);
            float roomClip = ceilClip * brickFade * floorFade;

            vec2 nUv1 = vec2(vUv.x * 4.5 + uTime * 0.035 + uSeed, along * 3.1 - uTime * 0.055);
            vec2 nUv2 = vec2(vUv.x * 8.2 - uTime * 0.022 + uSeed * 1.7, along * 5.2 + uTime * 0.028);
            float wisp = fbm3(nUv1) * 0.65 + fbm3(nUv2) * 0.35;
            float dustMod = mix(0.68, 1.52, wisp);

            // Crisp iron-bar ray striations visible inside the dusty air
            float barStreak = 0.68 + 0.32 * sin(vUv.x * 44.0 + uSeed);
            float alpha = entryFade * distFade * edgeFade * camFade * roomClip * dustMod * barStreak;
            alpha *= uOpacity * uHaze;

            vec3 col = mix(uColor, uColor * 1.18 + vec3(0.05), pow(1.0 - along, 2.2) * 0.45);
            gl_FragColor = vec4(col * alpha, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    shaftMats.push(shaftMat);

    const beamMesh = new THREE.Mesh(beamGeo, shaftMat);
    beamMesh.position.set(0, 0.02, 0.16);
    beamMesh.quaternion.copy(beamQuat);
    beamMesh.scale.set(win.width * 1.04, beamLen, win.height * 1.05);
    beamMesh.renderOrder = 4;
    wg.add(beamMesh);

    const coreMat = track(shaftMat.clone());
    coreMat.uniforms = {
      uTime: shaftMat.uniforms.uTime,
      uHaze: shaftMat.uniforms.uHaze,
      uOpacity: { value: win.isHero ? 0.26 : 0.18 },
      uColor: { value: new THREE.Color(0xeef4fa) },
      uSeed: { value: i * 7.1 + 3.4 },
      uCameraPos: shaftMat.uniforms.uCameraPos,
    };
    const coreMesh = new THREE.Mesh(beamGeo, coreMat);
    coreMats.push(coreMat);
    coreMesh.position.set(0, 0.02, 0.18);
    coreMesh.quaternion.copy(beamQuat);
    coreMesh.scale.set(win.width * 0.62, beamLen * 0.94, win.height * 0.62);
    coreMesh.renderOrder = 4;
    wg.add(coreMesh);

    const barMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: shaftMat.uniforms.uTime,
          uHaze: shaftMat.uniforms.uHaze,
          uOpacity: { value: win.isHero ? 0.26 : 0.17 },
          uColor: { value: new THREE.Color(0xe0ecf7) },
          uSeed: { value: i * 2.9 },
          uCameraPos: shaftMat.uniforms.uCameraPos,
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uHaze;
          uniform float uOpacity;
          uniform vec3 uColor;
          uniform float uSeed;
          uniform vec3 uCameraPos;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          ${SHARED_NOISE_GLSL}

          void main() {
            float along = 1.0 - vUv.y;
            float sideMask = smoothstep(0.0, 0.24, vUv.x) * smoothstep(1.0, 0.76, vUv.x);
            float entryFade = smoothstep(0.0, 0.05, along);
            float distFade = pow(clamp(1.0 - along, 0.0, 1.0), 1.65);
            float floorFade = smoothstep(-0.05, 0.35, vWorldPos.y);

            // Prevent flat god-ray sheets from slicing hard through brick wall or ceiling beams!
            float ceilClip = smoothstep(3.48, 3.04, vWorldPos.y);
            float brickFade = vWorldPos.x < -5.8 ? smoothstep(3.75, 2.7, vWorldPos.z) : 1.0;
            float roomClip = ceilClip * brickFade * floorFade;

            vec3 V = normalize(uCameraPos - vWorldPos);
            float viewFade = smoothstep(0.08, 0.42, abs(dot(normalize(vWorldNormal), V)));
            float camFade = smoothstep(0.55, 2.1, length(uCameraPos - vWorldPos));

            // Clear distinct window-bar god-ray bands pouring diagonally into the room
            float bars = smoothstep(-0.22, 0.38, sin(vUv.x * 7.0 * 6.2831853 + 1.57));
            float barMul = mix(0.22, 1.24, bars);

            float wisp = fbm3(vec2(vUv.x * 3.8 + uTime * 0.04 + uSeed, along * 2.8 - uTime * 0.06));
            float alpha = sideMask * entryFade * distFade * roomClip * viewFade * camFade * barMul;
            alpha *= mix(0.62, 1.5, wisp) * uOpacity * uHaze;

            vec3 col = uColor;
            gl_FragColor = vec4(col * alpha, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    barMats.push(barMat);

    const sheetA = new THREE.Mesh(barSheetGeo, barMat);
    sheetA.position.set(0, 0.02, 0.17);
    sheetA.quaternion.copy(beamQuat);
    sheetA.scale.set(win.width * 1.18, beamLen * 0.92, 1);
    sheetA.renderOrder = 4;
    wg.add(sheetA);

    const sheetB = new THREE.Mesh(barSheetGeo, barMat);
    sheetB.position.set(0, 0.02, 0.17);
    const tiltRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.34);
    sheetB.quaternion.copy(beamQuat).multiply(tiltRot);
    sheetB.scale.set(win.width * 0.96, beamLen * 0.88, 1);
    sheetB.renderOrder = 4;
    wg.add(sheetB);

    beamEntries.push({
      rotY: win.rotY,
      isHero: win.isHero,
      beamMesh,
      coreMesh,
      sheetA,
      sheetB,
      baseWidth: win.width,
      baseHeight: win.height,
    });

    const haloMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uHaze: { value: 1.0 },
          uOpacity: { value: win.isHero ? 0.14 : 0.095 },
          uColor: { value: new THREE.Color(0xe4effa) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uHaze;
          uniform float uOpacity;
          uniform vec3 uColor;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          ${SHARED_NOISE_GLSL}
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            float soft = pow(clamp(1.0 - r, 0.0, 1.0), 2.5);
            float wisp = 0.85 + 0.15 * fbm3(vUv * 3.0 + vec2(uTime * 0.02, -uTime * 0.03));
            float ceilClip = smoothstep(3.52, 3.08, vWorldPos.y);
            float brickFade = vWorldPos.x < -5.8 ? smoothstep(3.75, 2.85, vWorldPos.z) : 1.0;
            float a = soft * wisp * ceilClip * brickFade * uOpacity * uHaze;
            gl_FragColor = vec4(uColor * a, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    haloMats.push(haloMat);

    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.set(0, 0.0, 0.22);
    haloMesh.scale.set(win.width * 1.42, win.height * 1.54, 1);
    haloMesh.renderOrder = 5;
    wg.add(haloMesh);

    root.add(wg);
  }

  // ================= 2. HANGING LAMP VOLUMETRIC HAZE CONES =================
  const lampConeGeo = track(new THREE.CylinderGeometry(0.14, 1.55, 2.7, 22, 1, true));
  lampConeGeo.translate(0, -1.35, 0);
  const lampConeMats: THREE.ShaderMaterial[] = [];

  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i];
    const lm = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uHaze: { value: 1.0 },
          uPower: { value: 1.0 },
          uColor: { value: new THREE.Color(l.color) },
          uSeed: { value: i * 5.7 + 0.8 },
          uCameraPos: { value: new THREE.Vector3() },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uHaze;
          uniform float uPower;
          uniform vec3 uColor;
          uniform float uSeed;
          uniform vec3 uCameraPos;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          ${SHARED_NOISE_GLSL}

          void main() {
            float along = 1.0 - vUv.y;
            float entry = smoothstep(0.0, 0.11, along);
            float fall = pow(clamp(1.0 - along, 0.0, 1.0), 2.1);
            vec3 V = normalize(uCameraPos - vWorldPos);
            float edge = pow(abs(dot(normalize(vWorldNormal), V)), 1.9);
            float camFade = smoothstep(0.45, 1.8, length(uCameraPos - vWorldPos));
            float wisp = 0.72 + 0.5 * fbm3(vec2(vUv.x * 5.0 + uSeed, along * 3.0 - uTime * 0.07));
            float a = entry * fall * edge * camFade * wisp * 0.052 * uHaze * uPower;
            gl_FragColor = vec4(uColor * a, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    lampConeMats.push(lm);

    const cone = new THREE.Mesh(lampConeGeo, lm);
    cone.position.set(l.position.x, l.position.y + 0.02, l.position.z);
    cone.renderOrder = 4;
    root.add(cone);
  }

  // ================= 3. GPU-ILLUMINATED SPARKLING AMBIENT DUST MOTES (1100 PARTICLES) =================
  // No flat ground-smoke planes: crisp airborne motes swirl around player motion and glint sharply in light beams!
  const moteCount = 1100;
  const basePos = new Float32Array(moteCount * 3);
  const aPhase = new Float32Array(moteCount);
  const aSize = new Float32Array(moteCount);
  const aSpeed = new Float32Array(moteCount);
  const aDrift = new Float32Array(moteCount * 3);

  for (let i = 0; i < moteCount; i++) {
    const nearWindow = i < moteCount * 0.44;
    let x: number;
    let y: number;
    let z: number;
    if (nearWindow) {
      const w = windows[i % windows.length];
      const inward = 0.3 + Math.random() * 5.4;
      const spreadX = (Math.random() - 0.5) * (w.width + 2.4);
      const localP = new THREE.Vector3(
        spreadX,
        -0.08 - Math.random() * 2.55 + (Math.random() - 0.5) * 0.65,
        inward,
      );
      localP.applyAxisAngle(new THREE.Vector3(0, 1, 0), w.rotY);
      x = THREE.MathUtils.clamp(w.position.x + localP.x, -11.6, 11.6);
      y = THREE.MathUtils.clamp(w.position.y + localP.y, 0.2, 3.55);
      z = THREE.MathUtils.clamp(w.position.z + localP.z, -8.6, 8.6);
    } else if (i > moteCount * 0.85) {
      x = 12.2 + Math.random() * 17.5;
      y = 0.35 + Math.random() * 2.85;
      z = -2.6 + Math.random() * 4.6;
    } else {
      x = (Math.random() - 0.5) * 22.8;
      y = 0.18 + Math.random() * 3.4;
      z = (Math.random() - 0.5) * 16.8;
    }
    basePos[i * 3] = x;
    basePos[i * 3 + 1] = y;
    basePos[i * 3 + 2] = z;
    aPhase[i] = Math.random() * Math.PI * 2;
    aSize[i] = 0.013 + Math.pow(Math.random(), 2.4) * 0.04;
    aSpeed[i] = 0.25 + Math.random() * 0.72;
    aDrift[i * 3] = (Math.random() - 0.5) * 0.68;
    aDrift[i * 3 + 1] = 0.08 + Math.random() * 0.32;
    aDrift[i * 3 + 2] = (Math.random() - 0.5) * 0.68;
  }

  const dustGeo = track(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  dustGeo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
  dustGeo.setAttribute('aDrift', new THREE.BufferAttribute(aDrift, 3));

  const dustShaderMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uVentSpeed: { value: 1.0 },
        uHaze: { value: 1.0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uPlayerPos: { value: new THREE.Vector3() },
        uPlayerSpeed: { value: 0.0 },
        uFlashPos: { value: new THREE.Vector3() },
        uFlashDir: { value: new THREE.Vector3(0, 0, -1) },
        uFlashOn: { value: 1.0 },
        uMuzzlePos: { value: new THREE.Vector3() },
        uMuzzlePower: { value: 0.0 },
        uWinPos: { value: winPosArr },
        uWinDir: { value: winDirArr },
        uWinColor: { value: new THREE.Color(0xf0f4fa) },
        uWinPower: { value: 1.0 },
        uLampPos: { value: lampPosArr },
        uLampCol: { value: lampColArr },
        uLampPower: { value: lampPowerArr },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        attribute float aSize;
        attribute float aSpeed;
        attribute vec3 aDrift;

        uniform float uTime;
        uniform float uVentSpeed;
        uniform float uHaze;
        uniform float uPixelRatio;
        uniform vec3 uPlayerPos;
        uniform float uPlayerSpeed;
        uniform vec3 uFlashPos;
        uniform vec3 uFlashDir;
        uniform float uFlashOn;
        uniform vec3 uMuzzlePos;
        uniform float uMuzzlePower;
        uniform vec3 uWinPos[4];
        uniform vec3 uWinDir[4];
        uniform vec3 uWinColor;
        uniform float uWinPower;
        uniform vec3 uLampPos[6];
        uniform vec3 uLampCol[6];
        uniform float uLampPower[6];

        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkle;

        void main() {
          float t = uTime * aSpeed * uVentSpeed + aPhase;

          vec3 offset;
          offset.x = sin(t * 0.43 + aPhase) * 0.42 + cos(t * 0.91 + aDrift.z * 5.0) * 0.14;
          offset.y = sin(t * 0.31 + aPhase * 1.3) * 0.28 + fract((uTime * 0.025 * aDrift.y * uVentSpeed) + aPhase * 0.159) * 0.55 - 0.27;
          offset.z = cos(t * 0.38 + aPhase * 0.7) * 0.42 + sin(t * 0.83 + aDrift.x * 5.0) * 0.14;
          vec3 wp = position + offset;

          // Subtle wake disturbance when the operator walks/sprints past hanging dust motes
          vec2 pDelta = wp.xz - uPlayerPos.xz;
          float pDist = length(pDelta);
          if (pDist < 2.2 && pDist > 0.01 && uPlayerSpeed > 0.25) {
            float push = smoothstep(2.2, 0.25, pDist) * min(1.0, uPlayerSpeed / 4.2);
            vec2 dir = pDelta / pDist;
            wp.xz += dir * push * 0.48;
            wp.y += push * (0.28 + 0.16 * sin(uTime * 5.0 + aPhase));
          }
          wp.y = clamp(wp.y, 0.1, 3.65);

          // Sharp specular-like glint spikes so dust motes genuinely sparkle when crossing light!
          float twWave = 0.5 + 0.5 * sin(uTime * (2.6 + aSpeed * 4.8) + aPhase * 17.3);
          float sparkle = pow(twWave, 10.0);
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + aPhase * 6.7) + sparkle * 1.85;

          vec3 lit = vec3(0.035, 0.038, 0.042);

          // Window daylight beams cause vivid golden-silver glinting
          for (int i = 0; i < 4; i++) {
            vec3 toM = wp - uWinPos[i];
            float along = dot(toM, uWinDir[i]);
            if (along > 0.0 && along < 7.8) {
              vec3 perp = toM - uWinDir[i] * along;
              float r = length(perp);
              float coneR = 0.95 + along * 0.38;
              float inBeam = smoothstep(coneR * 1.32, coneR * 0.24, r);
              float att = exp(-along * 0.27);
              lit += uWinColor * uWinPower * inBeam * att * twinkle;
            }
          }

          // Hanging bulb halos
          for (int i = 0; i < 6; i++) {
            float d = length(wp - uLampPos[i]);
            lit += uLampCol[i] * exp(-d * 0.56) * 0.72 * uLampPower[i] * (0.78 + sparkle * 1.1);
          }

          // Live tactical flashlight SpotLight makes nearby motes sparkle vividly!
          if (uFlashOn > 0.5) {
            vec3 toF = wp - uFlashPos;
            float dF = length(toF);
            vec3 dirF = toF / max(0.001, dF);
            float spot = smoothstep(0.84, 0.975, dot(dirF, normalize(uFlashDir)));
            float attF = exp(-dF * 0.20);
            lit += vec3(1.5, 1.38, 1.16) * spot * attF * (0.85 + sparkle * 1.6);
          }

          // Muzzle flash burst lighting nearby airborne dust
          if (uMuzzlePower > 0.01) {
            float dM = length(wp - uMuzzlePos);
            lit += vec3(1.65, 1.05, 0.52) * exp(-dM * 0.62) * uMuzzlePower;
          }

          vec4 mv = modelViewMatrix * vec4(wp, 1.0);
          float dist = max(0.35, -mv.z);
          float lum = max(lit.r, max(lit.g, lit.b));

          float nearFade = smoothstep(0.35, 1.0, dist);
          float farFade = smoothstep(26.0, 12.0, dist);

          vColor = lit;
          vSparkle = clamp(sparkle * clamp(lum, 0.0, 1.5), 0.0, 1.0);
          vAlpha = clamp(lum * 0.78 * uHaze * nearFade * farFade, 0.0, 0.96);
          float sizeBoost = mix(0.82, 1.72, clamp(lum * 0.55 + vSparkle * 0.65, 0.0, 1.0));
          gl_PointSize = clamp((aSize * sizeBoost * 430.0 * uPixelRatio) / dist, 1.15, 16.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkle;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          // Crisp sparkling pinpoint center + soft circular halo
          float core = pow(1.0 - r, 3.2) * (0.85 + vSparkle * 0.85);
          float halo = pow(1.0 - r, 1.9) * 0.45;
          float a = (core + halo) * vAlpha;
          vec3 col = mix(vColor, vec3(1.0, 0.99, 0.95), vSparkle * 0.55);
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const dustPoints = new THREE.Points(dustGeo, dustShaderMat);
  dustPoints.frustumCulled = false;
  dustPoints.renderOrder = 5;
  root.add(dustPoints);

  // ================= 4. DYNAMIC KICKED-UP SPARKLING GRIT & DUST MOTE BURST POOL =================
  const gritCount = 360;
  const gritPos = new Float32Array(gritCount * 3);
  const gritVel = new Float32Array(gritCount * 3);
  const gritAge = new Float32Array(gritCount);
  const gritLife = new Float32Array(gritCount);
  const gritGrav = new Float32Array(gritCount);
  const gritSize = new Float32Array(gritCount);
  const gritPhase = new Float32Array(gritCount);
  const gritAlpha = new Float32Array(gritCount);

  for (let i = 0; i < gritCount; i++) {
    gritPos[i * 3 + 1] = -50; // Hidden underground until spawned
    gritLife[i] = 0;
    gritSize[i] = 0.02 + Math.random() * 0.032;
    gritPhase[i] = Math.random() * Math.PI * 2;
  }

  const gritGeo = track(new THREE.BufferGeometry());
  const gritPosAttr = new THREE.BufferAttribute(gritPos, 3);
  const gritAlphaAttr = new THREE.BufferAttribute(gritAlpha, 1);
  gritGeo.setAttribute('position', gritPosAttr);
  gritGeo.setAttribute('aAlpha', gritAlphaAttr);
  gritGeo.setAttribute('aSize', new THREE.BufferAttribute(gritSize, 1));
  gritGeo.setAttribute('aPhase', new THREE.BufferAttribute(gritPhase, 1));

  const gritMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uFlashPos: dustShaderMat.uniforms.uFlashPos,
        uFlashDir: dustShaderMat.uniforms.uFlashDir,
        uFlashOn: dustShaderMat.uniforms.uFlashOn,
        uWinPos: { value: winPosArr },
        uWinDir: { value: winDirArr },
        uLampPos: { value: lampPosArr },
        uLampCol: { value: lampColArr },
        uLampPower: { value: lampPowerArr },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform vec3 uFlashPos;
        uniform vec3 uFlashDir;
        uniform float uFlashOn;
        uniform vec3 uWinPos[4];
        uniform vec3 uWinDir[4];
        uniform vec3 uLampPos[6];
        uniform vec3 uLampCol[6];
        uniform float uLampPower[6];
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec3 wp = position;
          float tw = 0.72 + 0.28 * sin(uTime * 11.0 + aPhase * 9.0) + pow(0.5 + 0.5 * sin(uTime * 7.5 + aPhase * 13.0), 8.0) * 1.4;
          vec3 lit = vec3(0.32, 0.30, 0.27);
          for (int i = 0; i < 4; i++) {
            vec3 toM = wp - uWinPos[i];
            float along = dot(toM, uWinDir[i]);
            if (along > 0.0 && along < 7.8) {
              float r = length(toM - uWinDir[i] * along);
              float coneR = 1.0 + along * 0.4;
              lit += vec3(1.15, 1.18, 1.24) * smoothstep(coneR * 1.3, coneR * 0.2, r) * exp(-along * 0.28) * tw;
            }
          }
          for (int i = 0; i < 6; i++) {
            float d = length(wp - uLampPos[i]);
            lit += uLampCol[i] * exp(-d * 0.58) * 0.65 * uLampPower[i];
          }
          if (uFlashOn > 0.5) {
            vec3 toF = wp - uFlashPos;
            float dF = length(toF);
            float spot = smoothstep(0.83, 0.975, dot(toF / max(0.001, dF), normalize(uFlashDir)));
            lit += vec3(1.45, 1.32, 1.08) * spot * exp(-dF * 0.22) * tw;
          }
          vec4 mv = modelViewMatrix * vec4(wp, 1.0);
          float dist = max(0.25, -mv.z);
          vColor = lit;
          vAlpha = aAlpha * smoothstep(0.22, 0.55, dist);
          gl_PointSize = clamp((aSize * 460.0 * uPixelRatio) / dist, 1.2, 12.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          float a = pow(1.0 - r, 2.4) * vAlpha;
          gl_FragColor = vec4(vColor * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const gritPoints = new THREE.Points(gritGeo, gritMat);
  gritPoints.frustumCulled = false;
  gritPoints.renderOrder = 6;
  root.add(gritPoints);

  let gritCursor = 0;
  const spawnGritBurst = (
    origin: THREE.Vector3,
    normal: THREE.Vector3 | null,
    count: number,
    speed = 1.65,
    gravity = 1.8,
    lifeMin = 0.6,
    lifeMax = 1.9,
  ) => {
    for (let i = 0; i < count; i++) {
      const idx = gritCursor;
      gritCursor = (gritCursor + 1) % gritCount;
      gritPos[idx * 3] = origin.x + (Math.random() - 0.5) * 0.14;
      gritPos[idx * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.1;
      gritPos[idx * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.14;

      let vx = (Math.random() - 0.5) * speed * 1.45;
      let vy = (0.25 + Math.random() * 0.85) * speed * 0.9;
      let vz = (Math.random() - 0.5) * speed * 1.45;
      if (normal) {
        const push = speed * (0.45 + Math.random() * 0.95);
        vx += normal.x * push;
        vy += normal.y * push;
        vz += normal.z * push;
      }
      gritVel[idx * 3] = vx;
      gritVel[idx * 3 + 1] = vy;
      gritVel[idx * 3 + 2] = vz;
      gritAge[idx] = 0;
      gritLife[idx] = lifeMin + Math.random() * (lifeMax - lifeMin);
      gritGrav[idx] = gravity * (0.45 + Math.random() * 0.95);
      gritAlpha[idx] = 0.72 + Math.random() * 0.28;
    }
    gritPosAttr.needsUpdate = true;
    gritAlphaAttr.needsUpdate = true;
  };

  // ================= 5. TACTICAL FLASHLIGHT VOLUMETRIC CONE =================
  const flashConeGeo = track(new THREE.CylinderGeometry(0.055, 1.48, 10.5, 24, 1, true));
  flashConeGeo.rotateX(Math.PI / 2);
  flashConeGeo.translate(0, 0, -5.25);

  const flashConeMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHaze: { value: 1.0 },
        uEnabled: { value: 1.0 },
        uCameraPos: { value: new THREE.Vector3() },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uHaze;
        uniform float uEnabled;
        uniform vec3 uCameraPos;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${SHARED_NOISE_GLSL}

        void main() {
          if (uEnabled < 0.5) discard;
          float along = 1.0 - vUv.y;
          float entry = smoothstep(0.02, 0.16, along);
          float distFade = pow(clamp(1.0 - along, 0.0, 1.0), 1.9);
          vec3 V = normalize(uCameraPos - vWorldPos);
          float edge = pow(abs(dot(normalize(vWorldNormal), V)), 1.95);
          float wisp = 0.65 + 0.7 * fbm3(vec2(vUv.x * 4.2 + uTime * 0.14, along * 4.0 - uTime * 0.18));
          float a = entry * distFade * edge * wisp * 0.068 * uHaze;
          gl_FragColor = vec4(vec3(0.95, 0.90, 0.78) * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const flashlightCone = new THREE.Mesh(flashConeGeo, flashConeMat);
  flashlightCone.position.set(0.18, -0.14, -0.08);
  flashlightCone.renderOrder = 6;

  // ================= 6. INTERACTIVE GUNSHOT SMOKE, IMPACT & FOOTSTEP DUST PUFF POOL =================
  const puffTex = track(buildCloudPuffTexture());
  const poolSize = 120;
  const puffPool: DustPuff[] = [];
  let poolCursor = 0;

  for (let i = 0; i < poolSize; i++) {
    const mat = track(
      new THREE.SpriteMaterial({
        map: puffTex,
        color: 0xcabfae,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 5;
    root.add(sprite);
    puffPool.push({
      sprite,
      mat,
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 1,
      startScale: 0.15,
      endScale: 0.95,
      baseColor: new THREE.Color(0xcabfae),
      baseOpacity: 0.25,
      rotSpeed: 0,
      driftUp: 0.16,
      active: false,
    });
  }

  const spawnDustBurst = (
    origin: THREE.Vector3,
    normal: THREE.Vector3 | null,
    count: number,
    size = 0.24,
    speed = 0.85,
    colorHex = 0xc8bfb0,
    opacity = 0.30,
    lifeMin = 0.85,
    lifeMax = 2.0,
    driftUp = 0.16,
  ) => {
    for (let i = 0; i < count; i++) {
      const p = puffPool[poolCursor];
      poolCursor = (poolCursor + 1) % poolSize;
      p.active = true;
      p.age = 0;
      p.maxAge = lifeMin + Math.random() * (lifeMax - lifeMin);
      p.startScale = size * (0.55 + Math.random() * 0.45);
      p.endScale = size * (2.85 + Math.random() * 2.1);
      p.baseColor.setHex(colorHex);
      p.baseOpacity = opacity * (0.72 + Math.random() * 0.48);
      p.rotSpeed = (Math.random() - 0.5) * 1.15;
      p.driftUp = driftUp;

      p.sprite.position.set(
        origin.x + (Math.random() - 0.5) * size * 0.45,
        origin.y + (Math.random() - 0.5) * size * 0.32,
        origin.z + (Math.random() - 0.5) * size * 0.45,
      );

      const vx = (Math.random() - 0.5) * speed * 1.3;
      const vy = (Math.random() * 0.7 + 0.12) * speed * 0.68;
      const vz = (Math.random() - 0.5) * speed * 1.3;
      p.vel.set(vx, vy, vz);
      if (normal) {
        p.vel.addScaledVector(normal, speed * (0.55 + Math.random() * 0.7));
      }

      p.mat.color.copy(p.baseColor);
      p.mat.rotation = Math.random() * Math.PI * 2;
      p.mat.opacity = p.baseOpacity * 0.18;
      p.sprite.scale.setScalar(p.startScale);
      p.sprite.visible = true;
    }
  };

  // Scratch vectors to avoid per-frame allocations
  const _tmpTo = new THREE.Vector3();
  const _litTint = new THREE.Color();

  const _dynTarget = new THREE.Vector3();
  const _dynDir = new THREE.Vector3();
  const _dynQuat = new THREE.Quaternion();
  const _negY = new THREE.Vector3(0, -1, 0);
  const _yAxis = new THREE.Vector3(0, 1, 0);
  const _sheetTilt = new THREE.Quaternion().setFromAxisAngle(_yAxis, Math.PI * 0.34);

  const update = (s: BunkerAtmosphereUpdate) => {
    const hazeFactor = s.ventilationLevel === 1 ? 1.15 : s.ventilationLevel === 2 ? 0.78 : 0.48;
    const ventSpeed = s.ventilationLevel === 1 ? 0.9 : s.ventilationLevel === 2 ? 1.35 : 1.9;
    const genPower = s.generatorLevel === 1 ? 0.65 : s.generatorLevel === 2 ? 1.02 : 1.28;
    const pSpeed = Math.hypot(s.playerVel.x, s.playerVel.z);
    const dayScale = s.daylightShaftScale;

    _dynTarget.set(s.sunOffsetX, -2.75, s.sunReachZ);
    const dynLen = Math.max(4.4, Math.min(8.2, _dynTarget.length() * 0.9));
    _dynDir.copy(_dynTarget).normalize();
    _dynQuat.setFromUnitVectors(_negY, _dynDir);

    for (let i = 0; i < beamEntries.length; i++) {
      const e = beamEntries[i];
      const baseBeamOp = e.isHero ? 0.30 : 0.21;
      const baseCoreOp = e.isHero ? 0.22 : 0.15;
      const baseBarOp = e.isHero ? 0.24 : 0.16;

      shaftMats[i].uniforms.uTime.value = s.time;
      shaftMats[i].uniforms.uHaze.value = hazeFactor;
      shaftMats[i].uniforms.uCameraPos.value.copy(s.cameraPos);
      shaftMats[i].uniforms.uColor.value.copy(s.daylightShaftColor);
      shaftMats[i].uniforms.uOpacity.value = baseBeamOp * dayScale;

      coreMats[i].uniforms.uColor.value.copy(s.daylightShaftColor);
      coreMats[i].uniforms.uOpacity.value = baseCoreOp * dayScale;

      barMats[i].uniforms.uColor.value.copy(s.daylightShaftColor);
      barMats[i].uniforms.uOpacity.value = baseBarOp * dayScale;

      e.beamMesh.quaternion.copy(_dynQuat);
      e.beamMesh.scale.set(e.baseWidth * 1.04, dynLen, e.baseHeight * 1.05);
      e.coreMesh.quaternion.copy(_dynQuat);
      e.coreMesh.scale.set(e.baseWidth * 0.62, dynLen * 0.94, e.baseHeight * 0.62);
      e.sheetA.quaternion.copy(_dynQuat);
      e.sheetA.scale.set(e.baseWidth * 1.18, dynLen * 0.92, 1);
      e.sheetB.quaternion.copy(_dynQuat).multiply(_sheetTilt);
      e.sheetB.scale.set(e.baseWidth * 0.96, dynLen * 0.88, 1);

      if (i < winDirArr.length) {
        winDirArr[i].copy(_dynDir).applyAxisAngle(_yAxis, e.rotY);
      }
    }
    for (let i = 0; i < haloMats.length; i++) {
      haloMats[i].uniforms.uTime.value = s.time;
      haloMats[i].uniforms.uHaze.value = hazeFactor;
      haloMats[i].uniforms.uColor.value.copy(s.daylightShaftColor);
      haloMats[i].uniforms.uOpacity.value = (beamEntries[i]?.isHero ? 0.22 : 0.15) * dayScale;
    }
    for (let i = 0; i < lampConeMats.length; i++) {
      const lm = lampConeMats[i];
      lm.uniforms.uTime.value = s.time;
      lm.uniforms.uHaze.value = hazeFactor;
      lm.uniforms.uCameraPos.value.copy(s.cameraPos);
      const liveI = s.lampIntensities[i] ?? lamps[i].baseIntensity;
      const pwr = Math.min(1.8, (liveI / Math.max(1, lamps[i].baseIntensity)) * 0.85 * genPower);
      lm.uniforms.uPower.value = pwr;
      lampPowerArr[i] = pwr;
    }

    dustPoints.visible = s.dustEnabled;
    if (s.dustEnabled) {
      dustShaderMat.uniforms.uTime.value = s.time;
      dustShaderMat.uniforms.uVentSpeed.value = ventSpeed;
      dustShaderMat.uniforms.uHaze.value = hazeFactor;
      dustShaderMat.uniforms.uWinColor.value.copy(s.daylightDustColor);
      dustShaderMat.uniforms.uWinPower.value = THREE.MathUtils.clamp(dayScale * 1.15, 0.08, 1.45);
      dustShaderMat.uniforms.uPlayerPos.value.copy(s.playerPos);
      dustShaderMat.uniforms.uPlayerSpeed.value = pSpeed;
      dustShaderMat.uniforms.uFlashPos.value.copy(s.flashPos);
      dustShaderMat.uniforms.uFlashDir.value.copy(s.flashDir);
      dustShaderMat.uniforms.uFlashOn.value = s.flashOn ? 1.0 : 0.0;
      dustShaderMat.uniforms.uMuzzlePos.value.copy(s.muzzlePos);
      dustShaderMat.uniforms.uMuzzlePower.value = s.muzzleIntensity;
    }

    gritMat.uniforms.uTime.value = s.time;
    const gritDrag = Math.exp(-s.dt * 1.45);
    let gritDirty = false;
    for (let i = 0; i < gritCount; i++) {
      if (gritLife[i] <= 0) continue;
      gritDirty = true;
      gritAge[i] += s.dt;
      if (gritAge[i] >= gritLife[i]) {
        gritLife[i] = 0;
        gritAlpha[i] = 0;
        gritPos[i * 3 + 1] = -50;
        continue;
      }
      gritVel[i * 3] *= gritDrag;
      gritVel[i * 3 + 2] *= gritDrag;
      gritVel[i * 3 + 1] -= gritGrav[i] * s.dt;
      gritPos[i * 3] += gritVel[i * 3] * s.dt + Math.sin(s.time * 2.2 + gritPhase[i]) * 0.08 * s.dt;
      gritPos[i * 3 + 1] += gritVel[i * 3 + 1] * s.dt;
      gritPos[i * 3 + 2] += gritVel[i * 3 + 2] * s.dt + Math.cos(s.time * 1.9 + gritPhase[i]) * 0.08 * s.dt;
      if (gritPos[i * 3 + 1] < 0.03) {
        gritPos[i * 3 + 1] = 0.03;
        gritVel[i * 3 + 1] = Math.abs(gritVel[i * 3 + 1]) * 0.2;
        gritVel[i * 3] *= 0.65;
        gritVel[i * 3 + 2] *= 0.65;
      }
      const k = gritAge[i] / gritLife[i];
      gritAlpha[i] = (1.0 - Math.pow(k, 1.5)) * 0.92;
    }
    if (gritDirty) {
      gritPosAttr.needsUpdate = true;
      gritAlphaAttr.needsUpdate = true;
    }

    flashConeMat.uniforms.uTime.value = s.time;
    flashConeMat.uniforms.uHaze.value = hazeFactor;
    flashConeMat.uniforms.uEnabled.value = s.flashOn ? 1.0 : 0.0;
    flashConeMat.uniforms.uCameraPos.value.copy(s.cameraPos);
    flashlightCone.visible = s.flashOn;

    // Update active smoke & dust puffs with local light scattering (windows, lamps & flashlight)
    const airDrag = Math.exp(-s.dt * 1.85);
    for (let i = 0; i < puffPool.length; i++) {
      const p = puffPool[i];
      if (!p.active) continue;
      p.age += s.dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const k = p.age / p.maxAge;
      p.vel.multiplyScalar(airDrag);
      p.vel.x += Math.sin(s.time * 0.75 + i) * 0.08 * s.dt;
      p.vel.z += Math.cos(s.time * 0.6 + i * 1.3) * 0.06 * s.dt;
      p.vel.y += p.driftUp * s.dt;
      p.sprite.position.addScaledVector(p.vel, s.dt);
      if (p.sprite.position.y < 0.07) {
        p.sprite.position.y = 0.07;
        p.vel.y = Math.abs(p.vel.y) * 0.14;
      }

      const scale = THREE.MathUtils.lerp(p.startScale, p.endScale, Math.pow(k, 0.68));
      p.sprite.scale.setScalar(scale);
      p.mat.rotation += p.rotSpeed * s.dt;

      // Subtle dynamic lighting tint so smoke crossing sunbeams or flashlight brightens organically
      let boost = 0.36;
      for (let w = 0; w < winPosArr.length; w++) {
        const d = p.sprite.position.distanceTo(winPosArr[w]);
        if (d < 7.5) boost += Math.exp(-d * 0.28) * 0.72 * dayScale;
      }
      if (s.flashOn) {
        _tmpTo.subVectors(p.sprite.position, s.flashPos);
        const df = _tmpTo.length();
        if (df < 11.0 && df > 0.05) {
          _tmpTo.divideScalar(df);
          const cone = THREE.MathUtils.clamp((_tmpTo.dot(s.flashDir) - 0.8) / 0.18, 0, 1);
          boost += cone * Math.exp(-df * 0.18) * 0.85;
        }
      }
      if (s.muzzleIntensity > 0.01) {
        const dm = p.sprite.position.distanceTo(s.muzzlePos);
        if (dm < 2.2) boost += Math.exp(-dm * 1.1) * s.muzzleIntensity * 0.9;
      }
      boost = Math.min(1.38, boost);
      _litTint.copy(p.baseColor).multiplyScalar(boost);
      p.mat.color.copy(_litTint);

      const env = k < 0.12 ? k / 0.12 : Math.pow(1.0 - (k - 0.12) / 0.88, 1.45);
      p.mat.opacity = p.baseOpacity * env;
    }
  };

  return {
    root,
    dustPoints,
    flashlightCone,
    spawnDustBurst,
    spawnGritBurst,
    update,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
