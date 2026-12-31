import * as THREE from 'three';

export interface TrueBodyRig {
  root: THREE.Group;
  update: (
    dt: number,
    playerPos: THREE.Vector3,
    eyeH: number,
    yaw: number,
    pitch: number,
    playerVel: THREE.Vector3,
    headBobPhase: number,
    crouching: boolean,
    isSprinting: boolean,
    stress: number,
    breathPhase: number,
    reloadDip: number,
  ) => void;
  dispose: () => void;
}

/**
 * Connected world-space first-person operator body ("True Body").
 * Renders Afghanka/Gorka jacket torso, canvas chest rig with mag pouches,
 * belt, knees, articulated thighs/shins, and lace-up boots grounded at y = 0.
 * Positioned slightly behind camera XZ so looking straight down reveals the
 * chest rig, legs, and stepping feet without near-plane clipping.
 */
export function buildTrueBodyRig(): TrueBodyRig {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Authentic 1990s post-Soviet palette (Gorka olive, khaki canvas rig, dark leather boots)
  const gorkaOlive = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4236, roughness: 0.94, metalness: 0.03 }),
  );
  const gorkaDark = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a2f26, roughness: 0.92, metalness: 0.04 }),
  );
  const rigCanvas = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c5340, roughness: 0.9, metalness: 0.05 }),
  );
  const rigStrap = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3d372a, roughness: 0.88, metalness: 0.08 }),
  );
  const beltLeather = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2b2018, roughness: 0.72, metalness: 0.12 }),
  );
  const buckleMetal = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7d7663, roughness: 0.35, metalness: 0.82 }),
  );
  const pantsOlive = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x32372f, roughness: 0.93, metalness: 0.03 }),
  );
  const kneePadMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x212320, roughness: 0.78, metalness: 0.08 }),
  );
  const bootLeather = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e1a17, roughness: 0.65, metalness: 0.1 }),
  );
  const bootSole = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x141312, roughness: 0.92, metalness: 0.04 }),
  );
  const telnyashka = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc2c7c8, roughness: 0.9, metalness: 0.02 }),
  );
  const telnStripe = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x304a63, roughness: 0.9, metalness: 0.02 }),
  );
  const bakeliteEdge = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7a341f, roughness: 0.48, metalness: 0.08 }),
  );

  // Pelvis / Hip assembly
  const pelvis = new THREE.Group();
  root.add(pelvis);

  const pelvisMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.21)), pantsOlive);
  pelvisMesh.position.set(0, 0, 0);
  pelvis.add(pelvisMesh);

  // Heavy belt & Soviet brass buckle (facing -Z)
  const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.345, 0.055, 0.225)), beltLeather);
  belt.position.set(0, 0.06, -0.002);
  pelvis.add(belt);
  const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.048, 0.018)), buckleMetal);
  buckle.position.set(0, 0.06, -0.118);
  pelvis.add(buckle);

  // Belt utility pouches on hips
  for (const sx of [-0.175, 0.175]) {
    const pouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.11, 0.095)), rigCanvas);
    pouch.position.set(sx, 0.02, -0.02);
    pelvis.add(pouch);
  }

  // Torso pivot (anchored above belt so breathing & crouch lean look organic)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.08, 0);
  pelvis.add(torsoPivot);

  const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.44, 0.22)), gorkaOlive);
  chest.position.set(0, 0.22, 0);
  torsoPivot.add(chest);

  // Dark shoulder reinforcement yoke (Gorka style)
  const yoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.39, 0.13, 0.235)), gorkaDark);
  yoke.position.set(0, 0.39, 0);
  torsoPivot.add(yoke);

  // Subtle telnyashka undershirt neckline peeking out when looking down
  const collarBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.088, 0.1, 0.06, 12)),
    telnyashka,
  );
  collarBase.position.set(0, 0.455, -0.005);
  torsoPivot.add(collarBase);
  const collarStripe = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.091, 0.094, 0.016, 12)),
    telnStripe,
  );
  collarStripe.position.set(0, 0.45, -0.005);
  torsoPivot.add(collarStripe);

  // Canvas Lifchik chest rig mounted on front (-Z)
  const rigPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.045)), rigCanvas);
  rigPanel.position.set(0, 0.21, -0.125);
  torsoPivot.add(rigPanel);

  // Three AK magazine pouches across the chest with bakelite mag tips peeking out
  for (const px of [-0.095, 0, 0.095]) {
    const magPouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.17, 0.055)), rigCanvas);
    magPouch.position.set(px, 0.19, -0.155);
    torsoPivot.add(magPouch);

    const flap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, 0.045, 0.06)), rigStrap);
    flap.position.set(px, 0.265, -0.157);
    torsoPivot.add(flap);

    const tip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.03, 0.04)), bakeliteEdge);
    tip.position.set(px, 0.285, -0.15);
    torsoPivot.add(tip);
  }

  // Shoulder straps over yoke
  for (const sx of [-0.115, 0.115]) {
    const strap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.16, 0.25)), rigStrap);
    strap.position.set(sx, 0.39, -0.005);
    torsoPivot.add(strap);
  }

  // Shoulder caps & upper arm stubs angling naturally forward toward the camera-mounted arms
  const shoulders = new THREE.Group();
  shoulders.position.set(0, 0.38, -0.01);
  torsoPivot.add(shoulders);

  const upperArmL = new THREE.Group();
  upperArmL.position.set(-0.225, 0, -0.02);
  const shCapL = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.074, 10, 8)), gorkaDark);
  upperArmL.add(shCapL);
  const armCylL = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.056, 0.066, 0.28, 10)),
    gorkaOlive,
  );
  armCylL.rotation.x = Math.PI / 2 - 0.52;
  armCylL.position.set(0.02, -0.07, -0.11);
  upperArmL.add(armCylL);
  shoulders.add(upperArmL);

  const upperArmR = new THREE.Group();
  upperArmR.position.set(0.225, 0, -0.02);
  const shCapR = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.074, 10, 8)), gorkaDark);
  upperArmR.add(shCapR);
  const armCylR = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.056, 0.066, 0.28, 10)),
    gorkaOlive,
  );
  armCylR.rotation.x = Math.PI / 2 - 0.52;
  armCylR.position.set(-0.02, -0.07, -0.11);
  upperArmR.add(armCylR);
  shoulders.add(upperArmR);

  // Articulated legs (thighs -> knees -> shins -> heavy boots grounded flush at y = 0)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, -0.03, 0);

    const thigh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.088, 0.074, 0.44, 10)),
      pantsOlive,
    );
    thigh.position.set(0, -0.22, 0);
    hip.add(thigh);

    // Thigh cargo pocket
    const cargo = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.14, 0.11)), gorkaDark);
    cargo.position.set(side * 0.078, -0.22, -0.01);
    hip.add(cargo);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const kneePad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.115, 0.11, 0.065)), kneePadMat);
    kneePad.position.set(0, 0.01, -0.062);
    knee.add(kneePad);

    const shin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.068, 0.058, 0.41, 10)),
      pantsOlive,
    );
    shin.position.set(0, -0.205, 0);
    knee.add(shin);

    // Ankle + lace-up Soviet leather boot (facing -Z)
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.41, 0);
    knee.add(ankle);

    const bootShaft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.062, 0.064, 0.13, 10)),
      bootLeather,
    );
    bootShaft.position.set(0, 0.04, 0);
    ankle.add(bootShaft);

    const bootFoot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.115, 0.085, 0.255)), bootLeather);
    bootFoot.position.set(0, -0.018, -0.065);
    ankle.add(bootFoot);

    const sole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.122, 0.025, 0.268)), bootSole);
    sole.position.set(0, -0.062, -0.065);
    ankle.add(sole);

    pelvis.add(hip);
    return { hip, knee, ankle };
  };

  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // Subtle mesh flags
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
    }
  });

  // Smoothed decoupled body yaw so head turns naturally before torso follows
  let bodyYaw = 0;
  let initialized = false;
  let currentHipY = 0.94;
  let currentCrouch = 0;

  return {
    root,
    update(
      dt,
      playerPos,
      eyeH,
      yaw,
      pitch,
      playerVel,
      headBobPhase,
      crouching,
      isSprinting,
      stress,
      breathPhase,
      reloadDip,
    ) {
      if (!initialized) {
        bodyYaw = yaw;
        initialized = true;
      }

      // Shortest angular delta between head yaw and torso yaw
      let delta = yaw - bodyYaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;

      const hSpeed = Math.hypot(playerVel.x, playerVel.z);
      const followRate = hSpeed > 0.45 ? 11.5 : 6.2;
      bodyYaw += delta * Math.min(1, dt * followRate);

      // Clamp head-vs-torso lag so shoulders always catch up on hard flicks
      let afterDelta = yaw - bodyYaw;
      while (afterDelta > Math.PI) afterDelta -= Math.PI * 2;
      while (afterDelta < -Math.PI) afterDelta += Math.PI * 2;
      const maxLag = 0.56;
      if (afterDelta > maxLag) bodyYaw = yaw - maxLag;
      if (afterDelta < -maxLag) bodyYaw = yaw + maxLag;

      // Ground plane beneath player feet
      const feetY = Math.max(0, playerPos.y - eyeH);

      // Offset torso backward along -forward so camera never clips inside the chest when looking down
      const fwdX = -Math.sin(bodyYaw);
      const fwdZ = -Math.cos(bodyYaw);
      const lookDownExtra = Math.max(0, -pitch - 0.5) * 0.085;
      const backOff = 0.16 + lookDownExtra;
      root.position.set(playerPos.x - fwdX * backOff, feetY, playerPos.z - fwdZ * backOff);
      root.rotation.y = bodyYaw;

      // Crouch blend lowers pelvis & bends knees while keeping boot soles planted near floor
      currentCrouch = THREE.MathUtils.damp(currentCrouch, crouching ? 1 : 0, 10, dt);
      const targetHipY = THREE.MathUtils.lerp(0.955, 0.57, currentCrouch);
      currentHipY = THREE.MathUtils.damp(currentHipY, targetHipY, 12, dt);

      const moveFactor = Math.min(1, hSpeed / (isSprinting ? 5.2 : 3.4));
      const stride = Math.sin(headBobPhase * 0.5) * (isSprinting ? 0.62 : crouching ? 0.34 : 0.46) * moveFactor;
      const bobDip = Math.abs(Math.cos(headBobPhase * 0.5)) * 0.045 * moveFactor;

      pelvis.position.y = currentHipY - bobDip;

      // Leg stride animation + crouch knee bend
      const crouchHipAngle = currentCrouch * 0.86;
      const crouchKneeAngle = currentCrouch * -1.48;

      const leftHipRot = crouchHipAngle + stride;
      const rightHipRot = crouchHipAngle - stride;
      const leftLift = Math.max(0, -stride) * 0.65;
      const rightLift = Math.max(0, stride) * 0.65;

      legL.hip.rotation.x = leftHipRot;
      legL.knee.rotation.x = crouchKneeAngle - leftLift;
      legL.ankle.rotation.x = -(legL.hip.rotation.x + legL.knee.rotation.x) * 0.72;

      legR.hip.rotation.x = rightHipRot;
      legR.knee.rotation.x = crouchKneeAngle - rightLift;
      legR.ankle.rotation.x = -(legR.hip.rotation.x + legR.knee.rotation.x) * 0.72;

      // Natural organic breathing modulated by adrenaline/stress
      const breathAmp = 0.012 + stress * 0.022;
      const breathWave = Math.sin(breathPhase);
      torsoPivot.scale.set(1 + breathWave * breathAmp, 1 + breathWave * breathAmp * 0.5, 1 + breathWave * breathAmp * 1.4);

      // Torso forward lean when sprinting, crouching, or checking chest rig during reload
      const sprintLean = isSprinting && hSpeed > 3.5 ? 0.14 : 0;
      const crouchLean = currentCrouch * 0.22;
      torsoPivot.rotation.x = -(sprintLean + crouchLean + reloadDip * 0.12) + breathWave * breathAmp * 0.4;
      torsoPivot.rotation.z = Math.sin(headBobPhase * 0.5) * 0.032 * moveFactor + reloadDip * 0.06;

      // Upper arms dip subtly when reloading or looking down
      upperArmL.rotation.x = reloadDip * -0.45;
      upperArmR.rotation.x = reloadDip * -0.15;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
