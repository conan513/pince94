import * as THREE from 'three';
import { CoopPlayerState } from './coopClient';

function makeCallsignSprite(name: string, accent: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(18, 20, 21, 0.78)';
  ctx.fillRect(16, 12, 224, 40);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 12, 224, 40);
  ctx.fillStyle = '#f0ebe0';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.92, 0.23, 1);
  sprite.position.set(0, 2.02, 0);
  sprite.renderOrder = 10;
  return sprite;
}

export class CoopAvatar {
  public readonly root = new THREE.Group();
  private torsoPivot = new THREE.Group();
  private headGroup = new THREE.Group();
  private gunGroup = new THREE.Group();
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private flashlight: THREE.SpotLight;
  private flashlightTarget = new THREE.Object3D();
  private targetPos = new THREE.Vector3();
  private targetYaw = 0;
  private targetPitch = 0;
  private targetCrouch = false;
  private targetLean = 0;
  private curCrouch = 0;
  private curLean = 0;
  private walkPhase = 0;
  private lastX = 0;
  private lastZ = 0;
  private badge: THREE.Sprite;
  private disposables: { dispose: () => void }[] = [];

  constructor(player: CoopPlayerState) {
    const track = <T extends { dispose: () => void }>(x: T): T => {
      this.disposables.push(x);
      return x;
    };

    const suitMat = track(new THREE.MeshStandardMaterial({ color: 0x242725, roughness: 0.9, metalness: 0.04 }));
    const vestMat = track(new THREE.MeshStandardMaterial({ color: 0x181a19, roughness: 0.86, metalness: 0.1 }));
    const helmetMat = track(new THREE.MeshStandardMaterial({ color: 0x2b302a, roughness: 0.72, metalness: 0.16 }));
    const gunMat = track(new THREE.MeshStandardMaterial({ color: 0x171819, roughness: 0.45, metalness: 0.75 }));
    const patchMat = track(
      new THREE.MeshStandardMaterial({ color: player.color, emissive: player.color, emissiveIntensity: 0.45, roughness: 0.5 }),
    );

    const legGeo = track(new THREE.BoxGeometry(0.17, 0.82, 0.19));
    this.legL = new THREE.Mesh(legGeo, suitMat);
    this.legL.position.set(-0.12, 0.41, 0);
    this.legL.castShadow = true;
    this.legR = new THREE.Mesh(legGeo, suitMat);
    this.legR.position.set(0.12, 0.41, 0);
    this.legR.castShadow = true;
    this.root.add(this.legL, this.legR);

    this.torsoPivot.position.set(0, 0.86, 0);
    this.root.add(this.torsoPivot);

    const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.56, 0.25)), suitMat);
    torso.position.set(0, 0.28, 0);
    torso.castShadow = true;
    this.torsoPivot.add(torso);

    const vest = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.44, 0.3)), vestMat);
    vest.position.set(0, 0.3, 0);
    vest.castShadow = true;
    this.torsoPivot.add(vest);

    const shoulderPatch = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.08, 0.04)), patchMat);
    shoulderPatch.position.set(0.24, 0.44, -0.02);
    this.torsoPivot.add(shoulderPatch);

    this.headGroup.position.set(0, 0.74, 0);
    const head = new THREE.Mesh(track(new THREE.BoxGeometry(0.23, 0.24, 0.24)), suitMat);
    head.castShadow = true;
    const helmet = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.15, 0.28)), helmetMat);
    helmet.position.set(0, 0.07, 0.01);
    helmet.castShadow = true;
    const visor = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.07, 0.04)), gunMat);
    visor.position.set(0, 0.01, -0.13);
    this.headGroup.add(head, helmet, visor);
    this.torsoPivot.add(this.headGroup);

    // Held weapon silhouette pointing down -Z
    this.gunGroup.position.set(0.2, 0.4, -0.22);
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.11, 0.46)), gunMat);
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.3, 8)), gunMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.28);
    this.gunGroup.add(body, barrel);
    this.torsoPivot.add(this.gunGroup);

    this.flashlight = new THREE.SpotLight(0xfff4e0, 0, 14, Math.PI / 5.5, 0.55, 1.8);
    this.flashlight.position.set(0, 0.02, -0.34);
    this.flashlightTarget.position.set(0, 0.02, -5.0);
    this.gunGroup.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.badge = makeCallsignSprite(player.name, player.color);
    this.root.add(this.badge);

    this.applyTarget(player, true);
  }

  public applyTarget(player: CoopPlayerState, snap = false): void {
    const feetY = player.y - (player.crouching ? 1.1 : 1.68);
    this.targetPos.set(player.x, feetY, player.z);
    this.targetYaw = player.yaw;
    this.targetPitch = player.pitch;
    this.targetCrouch = player.crouching;
    this.targetLean = player.lean;
    this.flashlight.intensity = player.flashlightOn ? 8.5 : 0;
    this.gunGroup.visible = player.weapon !== null;

    if (snap) {
      this.root.position.copy(this.targetPos);
      this.root.rotation.y = this.targetYaw;
      this.lastX = player.x;
      this.lastZ = player.z;
    }
  }

  public update(dt: number): void {
    const k = Math.min(1, dt * 12);
    this.root.position.lerp(this.targetPos, k);
    let dYaw = this.targetYaw - this.root.rotation.y;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.root.rotation.y += dYaw * k;

    this.curCrouch = THREE.MathUtils.damp(this.curCrouch, this.targetCrouch ? 1 : 0, 10, dt);
    this.curLean = THREE.MathUtils.damp(this.curLean, this.targetLean, 10, dt);

    const moved = Math.hypot(this.root.position.x - this.lastX, this.root.position.z - this.lastZ);
    this.lastX = this.root.position.x;
    this.lastZ = this.root.position.z;
    if (moved > 0.002) {
      this.walkPhase += moved * 5.2;
      this.legL.rotation.x = Math.sin(this.walkPhase) * 0.48;
      this.legR.rotation.x = -Math.sin(this.walkPhase) * 0.48;
    } else {
      this.legL.rotation.x *= 0.85;
      this.legR.rotation.x *= 0.85;
    }

    this.torsoPivot.position.y = 0.86 - this.curCrouch * 0.28;
    this.torsoPivot.rotation.z = -this.curLean * 0.22;
    this.torsoPivot.position.x = this.curLean * 0.14;
    this.headGroup.rotation.x = THREE.MathUtils.clamp(this.targetPitch * 0.65, -0.6, 0.6);
    this.gunGroup.rotation.x = THREE.MathUtils.clamp(this.targetPitch * 0.8, -0.7, 0.7);
    this.badge.position.y = 2.02 - this.curCrouch * 0.48;
  }

  public dispose(): void {
    (this.badge.material as THREE.SpriteMaterial).map?.dispose();
    this.badge.material.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
