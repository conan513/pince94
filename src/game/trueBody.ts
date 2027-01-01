import * as THREE from 'three';
import { HumanoidRagdoll } from './ragdoll';
import { ParkourAction, WeaponHand } from './types';

export interface TrueBodyRig {
  root: THREE.Group;
  applyRecoil: (impulseStrength: number, isShouldered: boolean, hand: WeaponHand) => void;
  syncFromRagdoll: (ragdoll: HumanoidRagdoll) => void;
  resetFromRagdoll: () => void;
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
    parkourAction?: ParkourAction,
    parkourPhase?: number,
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

  // Physical shoulder/torso recoil spring-damper state (shared by player & future NPC rigs)
  let recoilBack = 0;
  let recoilBackVel = 0;
  let recoilTwist = 0;
  let recoilTwistVel = 0;
  let recoilShiftZ = 0;
  let recoilShiftZVel = 0;
  let recoilShL = 0;
  let recoilShR = 0;

  const _qTmp = new THREE.Quaternion();
  const _qPelvis = new THREE.Quaternion();
  let inRagdoll = false;

  return {
    root,
    syncFromRagdoll(ragdoll: HumanoidRagdoll) {
      inRagdoll = true;
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);

      const pb = ragdoll.bones.pelvis.body;
      pelvis.position.set(pb.position.x, pb.position.y, pb.position.z);
      _qPelvis.set(pb.quaternion.x, pb.quaternion.y, pb.quaternion.z, pb.quaternion.w);
      pelvis.quaternion.copy(_qPelvis);

      // Torso relative to pelvis
      torsoPivot.position.set(0, 0.08, 0);
      torsoPivot.scale.set(1, 1, 1);
      ragdoll.computeLocalQuat('pelvis', 'torso', _qTmp);
      torsoPivot.quaternion.copy(_qTmp);

      // Shoulders / upper arms relative to torso
      upperArmL.position.set(-0.225, 0, -0.02);
      upperArmR.position.set(0.225, 0, -0.02);
      ragdoll.computeLocalQuat('torso', 'upperArmL', _qTmp);
      upperArmL.quaternion.copy(_qTmp);
      ragdoll.computeLocalQuat('torso', 'upperArmR', _qTmp);
      upperArmR.quaternion.copy(_qTmp);

      // Legs relative to pelvis -> hip -> knee
      ragdoll.computeLocalQuat('pelvis', 'thighL', _qTmp);
      legL.hip.quaternion.copy(_qTmp);
      ragdoll.computeLocalQuat('thighL', 'shinL', _qTmp);
      legL.knee.quaternion.copy(_qTmp);
      legL.ankle.rotation.set(0, 0, 0);

      ragdoll.computeLocalQuat('pelvis', 'thighR', _qTmp);
      legR.hip.quaternion.copy(_qTmp);
      ragdoll.computeLocalQuat('thighR', 'shinR', _qTmp);
      legR.knee.quaternion.copy(_qTmp);
      legR.ankle.rotation.set(0, 0, 0);
    },
    resetFromRagdoll() {
      if (!inRagdoll) return;
      inRagdoll = false;
      pelvis.quaternion.identity();
      torsoPivot.quaternion.identity();
      torsoPivot.position.set(0, 0.08, 0);
      torsoPivot.scale.set(1, 1, 1);
      upperArmL.quaternion.identity();
      upperArmR.quaternion.identity();
      upperArmL.position.set(-0.225, 0, -0.02);
      upperArmR.position.set(0.225, 0, -0.02);
      legL.hip.quaternion.identity();
      legL.knee.quaternion.identity();
      legR.hip.quaternion.identity();
      legR.knee.quaternion.identity();
      recoilBack = 0;
      recoilBackVel = 0;
      recoilTwist = 0;
      recoilTwistVel = 0;
      recoilShiftZ = 0;
      recoilShiftZVel = 0;
      recoilShL = 0;
      recoilShR = 0;
      initialized = false;
    },
    applyRecoil(impulseStrength: number, isShouldered: boolean, hand: WeaponHand) {
      const strength = THREE.MathUtils.clamp(impulseStrength, 0, 2.5);
      const handSign = hand === 'right' ? 1 : -1;
      const shoulderFactor = isShouldered ? 1.0 : 0.42;

      // Backward chest kick, spine torque (right shoulder twists right / -Y, left twists left / +Y),
      // and pelvis shove backward along +Z local.
      recoilBackVel += strength * (isShouldered ? 2.6 : 0.95);
      recoilTwistVel += -handSign * strength * (isShouldered ? 3.1 : 1.3);
      recoilShiftZVel += strength * (isShouldered ? 0.56 : 0.16);

      const primaryPunch = strength * (0.42 + 0.45 * shoulderFactor);
      const supportPunch = strength * 0.18;
      if (hand === 'right') {
        recoilShR = Math.min(1, recoilShR + primaryPunch);
        recoilShL = Math.min(1, recoilShL + supportPunch);
      } else {
        recoilShL = Math.min(1, recoilShL + primaryPunch);
        recoilShR = Math.min(1, recoilShR + supportPunch);
      }
    },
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
      parkourAction = 'none',
      parkourPhase = 0,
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

      // Integrate body/shoulder recoil spring-damper smoothly back to neutral stance
      const rDt = Math.min(dt, 0.05);
      const kBack = 85;
      const dBack = 12.5;
      const kTwist = 95;
      const dTwist = 13.0;
      const kShift = 105;
      const dShift = 14.0;
      recoilBackVel += ((0 - recoilBack) * kBack - recoilBackVel * dBack) * rDt;
      recoilTwistVel += ((0 - recoilTwist) * kTwist - recoilTwistVel * dTwist) * rDt;
      recoilShiftZVel += ((0 - recoilShiftZ) * kShift - recoilShiftZVel * dShift) * rDt;
      recoilBack = THREE.MathUtils.clamp(recoilBack + recoilBackVel * rDt, -0.06, 0.28);
      recoilTwist = THREE.MathUtils.clamp(recoilTwist + recoilTwistVel * rDt, -0.34, 0.34);
      recoilShiftZ = THREE.MathUtils.clamp(recoilShiftZ + recoilShiftZVel * rDt, -0.02, 0.11);
      recoilShL = THREE.MathUtils.damp(recoilShL, 0, 12, dt);
      recoilShR = THREE.MathUtils.damp(recoilShR, 0, 12, dt);

      pelvis.position.y = currentHipY - bobDip;
      pelvis.position.z = recoilShiftZ;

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

      // Torso forward lean when sprinting, crouching, or checking chest rig during reload + recoil kickback
      const sprintLean = isSprinting && hSpeed > 3.5 ? 0.14 : 0;
      const crouchLean = currentCrouch * 0.22;
      torsoPivot.rotation.x = -(sprintLean + crouchLean + reloadDip * 0.12) + breathWave * breathAmp * 0.4 + recoilBack;
      torsoPivot.rotation.y = recoilTwist;
      torsoPivot.rotation.z = Math.sin(headBobPhase * 0.5) * 0.032 * moveFactor + reloadDip * 0.06 - recoilTwist * 0.18;

      // Upper arms punch back into the firing shoulder pocket on shots
      upperArmL.position.z = -0.02 + recoilShL * 0.065;
      upperArmR.position.z = -0.02 + recoilShR * 0.065;
      upperArmL.rotation.x = reloadDip * -0.45 + recoilShL * 0.24;
      upperArmR.rotation.x = reloadDip * -0.15 + recoilShR * 0.24;

      // Apply authentic parkour leg / pelvis / torso choreography on top of base stance
      if (parkourAction === 'slide') {
        // Low extended baseball/tactical slide: right leg straight out front so boots are clearly visible!
        const sEnv = Math.sin(Math.min(1, parkourPhase) * Math.PI * 0.85 + 0.15);
        pelvis.position.y = THREE.MathUtils.lerp(pelvis.position.y, 0.28, sEnv);
        pelvis.position.z = 0.08 * sEnv;
        torsoPivot.rotation.x = THREE.MathUtils.lerp(torsoPivot.rotation.x, 0.62, sEnv);
        torsoPivot.rotation.z = THREE.MathUtils.lerp(torsoPivot.rotation.z, 0.18, sEnv);
        legR.hip.rotation.x = 1.38 * sEnv;
        legR.knee.rotation.x = -0.12 * sEnv;
        legR.ankle.rotation.x = 0.25 * sEnv;
        legL.hip.rotation.x = 0.92 * sEnv;
        legL.knee.rotation.x = -1.78 * sEnv;
        legL.ankle.rotation.x = 0.42 * sEnv;
        upperArmL.rotation.x = -0.6 * sEnv;
      } else if (parkourAction === 'vault') {
        // Dynamic lateral speed-vault tuck sweeping both knees sharply to the side
        const vArc = Math.sin(parkourPhase * Math.PI);
        pelvis.position.y += 0.22 * vArc;
        torsoPivot.rotation.x = -0.58 * vArc;
        torsoPivot.rotation.z = 0.48 * vArc;
        legL.hip.rotation.x = 1.25 * vArc;
        legL.knee.rotation.x = -1.65 * vArc;
        legR.hip.rotation.x = 1.05 * vArc;
        legR.knee.rotation.x = -1.48 * vArc;
        legL.hip.rotation.z = -0.35 * vArc;
        legR.hip.rotation.z = -0.35 * vArc;
        upperArmL.rotation.x = -0.95 * vArc;
      } else if (parkourAction === 'mantle') {
        // Heavy ledge heave: torso pitches forward over rim while knees drive up
        const mArc = Math.sin(parkourPhase * Math.PI);
        torsoPivot.rotation.x = -0.66 * mArc;
        legL.hip.rotation.x = 1.32 * mArc;
        legL.knee.rotation.x = -1.75 * mArc;
        legR.hip.rotation.x = 0.72 * mArc;
        legR.knee.rotation.x = -1.2 * mArc;
        upperArmL.rotation.x = -1.1 * mArc;
        upperArmR.rotation.x = -0.85 * mArc;
      } else if (parkourAction === 'roll') {
        // Tight tucked forward shoulder roll
        const rollAngle = parkourPhase * Math.PI * 2;
        pelvis.position.y = 0.42;
        torsoPivot.rotation.x = -Math.sin(rollAngle) * 0.95 - 0.45;
        legL.hip.rotation.x = 1.35;
        legL.knee.rotation.x = -1.85;
        legR.hip.rotation.x = 1.35;
        legR.knee.rotation.x = -1.85;
      } else {
        legL.hip.rotation.z = 0;
        legR.hip.rotation.z = 0;
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
