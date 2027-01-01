import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { PropMaterialSound } from './types';

const _shadowBox = new THREE.Box3();

export type ColliderShapeSpec =
  | {
      kind: 'box';
      width: number;
      height: number;
      depth: number;
      offset?: [number, number, number];
      euler?: [number, number, number];
    }
  | {
      kind: 'cylinder';
      radiusTop: number;
      radiusBottom: number;
      height: number;
      segments?: number;
      offset?: [number, number, number];
      euler?: [number, number, number];
    };

export interface DynamicProp {
  id: string;
  label: string;
  mesh: THREE.Object3D;
  body: CANNON.Body;
  sound: PropMaterialSound;
  mass: number;
  approxRadius: number;
  lastImpactAt: number;
  defaultPos: THREE.Vector3;
  defaultQuat: THREE.Quaternion;
  debugMesh?: THREE.Object3D;
  shadowMesh?: THREE.Mesh;
  shadowMat?: THREE.MeshBasicMaterial;
  shadowFloorY?: number;
  baseFootprintX?: number;
  baseFootprintZ?: number;
}

export interface StaticBodyRecord {
  id: string;
  body: CANNON.Body;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  active: boolean;
  debugMesh?: THREE.Object3D;
}

export interface PhysicsRoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingY: number;
}

export interface VaultMantleCandidate {
  kind: 'vault' | 'mantle';
  targetTopY: number;
  landingPos: THREE.Vector3;
  midPos: THREE.Vector3;
  obstacleRec: StaticBodyRecord;
}

const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 4;

// Collision filter groups so a grabbed prop never fights the player's own capsule
export const GROUP_DEFAULT = 1;
export const GROUP_PLAYER = 2;
export const GROUP_HELD = 4;
export const GROUP_RAGDOLL = 8;

const _tmpVec = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _box3 = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

function buildCannonShape(spec: ColliderShapeSpec): CANNON.Shape {
  if (spec.kind === 'box') {
    return new CANNON.Box(new CANNON.Vec3(spec.width * 0.5, spec.height * 0.5, spec.depth * 0.5));
  }
  return new CANNON.Cylinder(spec.radiusTop, spec.radiusBottom, spec.height, spec.segments ?? 16);
}

function estimateApproxRadius(shapes: ColliderShapeSpec[]): number {
  let maxR = 0.12;
  for (const s of shapes) {
    const r =
      s.kind === 'box'
        ? Math.hypot(s.width * 0.5, s.depth * 0.5)
        : Math.max(s.radiusTop, s.radiusBottom);
    if (r > maxR) maxR = r;
  }
  return maxR;
}

function buildDebugObjectForShape(spec: ColliderShapeSpec, color: number): THREE.Object3D {
  const geo =
    spec.kind === 'box'
      ? new THREE.BoxGeometry(spec.width, spec.height, spec.depth)
      : new THREE.CylinderGeometry(spec.radiusTop, spec.radiusBottom, spec.height, spec.segments ?? 16);
  const edges = new THREE.EdgesGeometry(geo);
  geo.dispose();
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    depthTest: true,
  });
  const line = new THREE.LineSegments(edges, mat);
  if (spec.offset) line.position.set(spec.offset[0], spec.offset[1], spec.offset[2]);
  if (spec.euler) line.rotation.set(spec.euler[0], spec.euler[1], spec.euler[2]);
  return line;
}

export class BunkerPhysics {
  public readonly mode: 'hideout' | 'factory' | 'unrecord';
  public readonly bounds: PhysicsRoomBounds;

  public readonly world: CANNON.World;
  public readonly props: DynamicProp[] = [];
  public readonly staticRecords: StaticBodyRecord[] = [];
  public readonly debugGroup = new THREE.Group();
  public onImpact?: (sound: PropMaterialSound, speed: number, pos?: { x: number; y: number; z: number }) => void;

  private readonly materials: Record<'concrete' | 'ragdoll' | PropMaterialSound, CANNON.Material>;
  private readonly playerBody: CANNON.Body;
  private playerActive = true;
  private accumulator = 0;
  private debugVisible = false;

  constructor(mode: 'hideout' | 'factory' | 'unrecord' = 'hideout') {
    this.mode = mode;
    this.bounds =
      mode === 'factory'
        ? {
            minX: -41.8,
            maxX: 41.8,
            minZ: -33.8,
            maxZ: 33.8,
            ceilingY: 17.0,
          }
        : mode === 'unrecord'
          ? {
              minX: -24.0,
              maxX: 24.0,
              minZ: -31.8,
              maxZ: 28.0,
              ceilingY: 18.0,
            }
          : {
              minX: -11.82,
              maxX: 11.82,
              minZ: -8.82,
              maxZ: 8.82,
              ceilingY: 3.78,
            };
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.82, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    (this.world.solver as CANNON.GSSolver).iterations = 24;
    (this.world.solver as CANNON.GSSolver).tolerance = 0.001;

    this.debugGroup.visible = false;

    this.materials = {
      concrete: new CANNON.Material('concrete'),
      ragdoll: new CANNON.Material('ragdoll'),
      wood: new CANNON.Material('wood'),
      metal: new CANNON.Material('metal'),
      glass: new CANNON.Material('glass'),
      rubber: new CANNON.Material('rubber'),
      plastic: new CANNON.Material('plastic'),
    };

    this.world.defaultContactMaterial.friction = 0.55;
    this.world.defaultContactMaterial.restitution = 0.08;

    const addPair = (
      a: keyof typeof this.materials,
      b: keyof typeof this.materials,
      friction: number,
      restitution: number,
    ) => {
      this.world.addContactMaterial(
        new CANNON.ContactMaterial(this.materials[a], this.materials[b], {
          friction,
          restitution,
          contactEquationStiffness: 1e7,
          contactEquationRelaxation: 3,
        }),
      );
    };

    // Realistic surface pairings
    addPair('concrete', 'wood', 0.65, 0.08);
    addPair('concrete', 'metal', 0.45, 0.14);
    addPair('concrete', 'glass', 0.35, 0.18);
    addPair('concrete', 'rubber', 0.88, 0.44);
    addPair('concrete', 'plastic', 0.52, 0.12);
    addPair('wood', 'wood', 0.62, 0.07);
    addPair('wood', 'metal', 0.48, 0.12);
    addPair('wood', 'glass', 0.32, 0.16);
    addPair('metal', 'metal', 0.38, 0.18);
    addPair('metal', 'glass', 0.25, 0.22);
    addPair('rubber', 'metal', 0.82, 0.38);
    addPair('rubber', 'wood', 0.84, 0.36);

    // High-grip fabric/gear/boot friction for skeletal ragdolls so fallen bodies stop decisively on concrete
    const addRagdollPair = (
      other: keyof typeof this.materials,
      friction: number,
      restitution: number,
    ) => {
      this.world.addContactMaterial(
        new CANNON.ContactMaterial(this.materials.ragdoll, this.materials[other], {
          friction,
          restitution,
          contactEquationStiffness: 1e7,
          contactEquationRelaxation: 3,
          frictionEquationStiffness: 1e7,
          frictionEquationRelaxation: 3,
        }),
      );
    };
    addRagdollPair('concrete', 1.45, 0.02);
    addRagdollPair('wood', 1.25, 0.02);
    addRagdollPair('metal', 1.05, 0.04);
    addRagdollPair('rubber', 1.55, 0.04);
    addRagdollPair('plastic', 1.15, 0.03);
    addRagdollPair('glass', 0.85, 0.05);
    addRagdollPair('ragdoll', 1.2, 0.02);

    // Build exact bunker room shell planes (floor, ceiling, 4 walls)
    const addPlane = (pos: [number, number, number], euler: [number, number, number]) => {
      const b = new CANNON.Body({
        mass: 0,
        material: this.materials.concrete,
        collisionFilterGroup: GROUP_DEFAULT,
        collisionFilterMask: GROUP_DEFAULT | GROUP_HELD | GROUP_RAGDOLL,
      });
      b.addShape(new CANNON.Plane());
      b.position.set(pos[0], pos[1], pos[2]);
      b.quaternion.setFromEuler(euler[0], euler[1], euler[2]);
      this.world.addBody(b);
    };

    addPlane([0, 0, 0], [-Math.PI / 2, 0, 0]);
    if (this.mode === 'factory' || this.mode === 'unrecord') {
      // Outer containment shell (North, South, West, East)
      addPlane([0, 0, this.bounds.minZ], [0, 0, 0]);
      addPlane([0, 0, this.bounds.maxZ], [0, Math.PI, 0]);
      addPlane([this.bounds.minX, 0, 0], [0, Math.PI / 2, 0]);
      addPlane([this.bounds.maxX, 0, 0], [0, -Math.PI / 2, 0]);
    } else {
      // Main bunker ceiling is enforced by ceilingClearanceAt() so the taller South parkour wing (4.55m) stays open
      addPlane([0, 0, this.bounds.minZ], [0, 0, 0]);
      // South wall is segmented with static boxes to leave the Parkour wing doorway open (x ∈ [2.5, 5.7], y ∈ [0, 2.9])
      this.addStaticBox('wall_south_west', -4.75, 9.0, 14.5, 0.36, 3.8, 1.9);
      this.addStaticBox('wall_south_east', 8.85, 9.0, 6.3, 0.36, 3.8, 1.9);
      this.addStaticBox('wall_south_lintel', 4.1, 9.0, 3.2, 0.36, 0.9, 3.35);
      addPlane([this.bounds.minX, 0, 0], [0, Math.PI / 2, 0]);
      // East wall is segmented with static boxes to leave the shooting range doorway open (z ∈ [-7.4, -3.8], y ∈ [0, 2.8])
      this.addStaticBox('wall_east_south', 12.0, 2.6, 0.36, 12.8, 3.8, 1.9);
      this.addStaticBox('wall_east_north', 12.0, -8.2, 0.36, 1.6, 3.8, 1.9);
      this.addStaticBox('wall_east_lintel', 12.0, -5.6, 0.36, 3.6, 1.0, 3.3);
    }

    // Kinematic player capsule driven by real player velocity so walking pushes/tips props!
    this.playerBody = new CANNON.Body({
      mass: 0,
      type: CANNON.Body.KINEMATIC,
      material: this.materials.rubber,
      position: new CANNON.Vec3(0, 0.85, 5.2),
      collisionFilterGroup: GROUP_PLAYER,
      collisionFilterMask: GROUP_DEFAULT,
    });
    this.playerBody.addShape(new CANNON.Cylinder(0.38, 0.38, 1.65, 12));
    this.world.addBody(this.playerBody);
  }

  public getConcreteMaterial(): CANNON.Material {
    return this.materials.concrete;
  }

  public getRagdollMaterial(): CANNON.Material {
    return this.materials.ragdoll;
  }

  public setPlayerActive(active: boolean): void {
    if (this.playerActive === active) return;
    this.playerActive = active;
    if (active) {
      this.world.addBody(this.playerBody);
    } else {
      this.world.removeBody(this.playerBody);
    }
  }

  public checkFootSlip(
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    playerHeight: number,
    isSprinting: boolean,
    heldPropId: string | null,
  ): { prop: DynamicProp; side: 'left' | 'right'; slipDir: THREE.Vector3 } | null {
    if (!isSprinting) return null;
    const hSpeed = Math.hypot(playerVel.x, playerVel.z);
    if (hSpeed < 4.15) return null;

    const feetY = playerPos.y - playerHeight;
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (p.id === heldPropId) continue;
      // Low/rollable/steppable physics objects sitting on or near the floor
      const propY = p.body.position.y;
      if (propY < feetY - 0.1 || propY > feetY + 0.52) continue;
      // Very heavy immovable-feeling crates (>26kg) bump instead of shooting out underfoot
      if (p.mass > 26) continue;

      const dx = p.body.position.x - playerPos.x;
      const dz = p.body.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const triggerR = Math.min(0.62, p.approxRadius + 0.28);
      if (dist > triggerR) continue;

      // Require stepping broadly INTO the object (not just brushing behind)
      const fwdX = playerVel.x / hSpeed;
      const fwdZ = playerVel.z / hSpeed;
      const ahead = dx * fwdX + dz * fwdZ;
      if (ahead < -0.16) continue;

      // Determine which foot hit it based on player's lateral right vector (-fwdZ, fwdX)
      const lat = dx * -fwdZ + dz * fwdX;
      const side: 'left' | 'right' = lat < 0 ? 'left' : 'right';

      // Kick the slipped-on prop realistically out backward/sideways beneath the boot!
      p.body.wakeUp();
      const kickMag = Math.max(2.6, Math.min(8.5, hSpeed * p.mass * 0.42));
      p.body.applyImpulse(
        new CANNON.Vec3(
          -fwdX * kickMag + (side === 'left' ? -fwdZ : fwdZ) * kickMag * 0.35,
          Math.min(2.2, kickMag * 0.28),
          -fwdZ * kickMag + (side === 'left' ? fwdX : -fwdX) * kickMag * 0.35,
        ),
        new CANNON.Vec3(0, 0.04, 0),
      );
      p.body.angularVelocity.set(
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 8,
      );

      return {
        prop: p,
        side,
        slipDir: new THREE.Vector3(fwdX, 0, fwdZ),
      };
    }
    return null;
  }

  public setDebugVisible(visible: boolean): void {
    this.debugVisible = visible;
    this.debugGroup.visible = visible;
    if (visible) {
      for (const p of this.props) {
        if (p.debugMesh) {
          p.debugMesh.position.copy(p.mesh.position);
          p.debugMesh.quaternion.copy(p.mesh.quaternion);
        }
      }
    }
  }

  public addStaticBox(
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    height: number,
    centerY?: number,
    rotationY = 0,
  ): StaticBodyRecord {
    const cy = centerY ?? height * 0.5;
    const body = new CANNON.Body({
      mass: 0,
      material: this.materials.concrete,
      position: new CANNON.Vec3(cx, cy, cz),
      collisionFilterGroup: GROUP_DEFAULT,
      collisionFilterMask: GROUP_DEFAULT | GROUP_HELD | GROUP_RAGDOLL,
    });
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), rotationY);
    const spec: ColliderShapeSpec = { kind: 'box', width, height, depth };
    body.addShape(buildCannonShape(spec));
    this.world.addBody(body);

    const debugMesh = buildDebugObjectForShape(spec, 0x45a8d4);
    debugMesh.position.set(cx, cy, cz);
    debugMesh.rotation.y = rotationY;
    this.debugGroup.add(debugMesh);

    const cos = Math.abs(Math.cos(rotationY));
    const sin = Math.abs(Math.sin(rotationY));
    const halfW = (width * cos + depth * sin) * 0.5;
    const halfD = (width * sin + depth * cos) * 0.5;

    const rec: StaticBodyRecord = {
      id,
      body,
      minX: cx - halfW,
      maxX: cx + halfW,
      minZ: cz - halfD,
      maxZ: cz + halfD,
      minY: cy - height * 0.5,
      maxY: cy + height * 0.5,
      active: true,
      debugMesh,
    };
    this.staticRecords.push(rec);
    return rec;
  }

  public addStaticCylinder(
    id: string,
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    height: number,
  ): StaticBodyRecord {
    const body = new CANNON.Body({
      mass: 0,
      material: this.materials.metal,
      position: new CANNON.Vec3(cx, cy, cz),
      collisionFilterGroup: GROUP_DEFAULT,
      collisionFilterMask: GROUP_DEFAULT | GROUP_HELD | GROUP_RAGDOLL,
    });
    const spec: ColliderShapeSpec = {
      kind: 'cylinder',
      radiusTop: radius,
      radiusBottom: radius,
      height,
      segments: 16,
    };
    body.addShape(buildCannonShape(spec));
    this.world.addBody(body);

    const debugMesh = buildDebugObjectForShape(spec, 0x45a8d4);
    debugMesh.position.set(cx, cy, cz);
    this.debugGroup.add(debugMesh);

    const rec: StaticBodyRecord = {
      id,
      body,
      minX: cx - radius,
      maxX: cx + radius,
      minZ: cz - radius,
      maxZ: cz + radius,
      minY: cy - height * 0.5,
      maxY: cy + height * 0.5,
      active: true,
      debugMesh,
    };
    this.staticRecords.push(rec);
    return rec;
  }

  public addStaticFromObject(id: string, obj: THREE.Object3D, pad = 0): StaticBodyRecord | null {
    obj.updateMatrixWorld(true);
    _box3.setFromObject(obj);
    if (_box3.isEmpty()) return null;
    _box3.getSize(_size);
    _box3.getCenter(_center);
    return this.addStaticBox(
      id,
      _center.x,
      _center.z,
      Math.max(0.04, _size.x + pad * 2),
      Math.max(0.04, _size.z + pad * 2),
      Math.max(0.04, _size.y + pad * 2),
      _center.y,
    );
  }

  public setStaticActiveByPrefix(prefix: string, active: boolean): void {
    for (const rec of this.staticRecords) {
      if (!rec.id.startsWith(prefix)) continue;
      if (rec.active === active) continue;
      rec.active = active;
      if (active) {
        this.world.addBody(rec.body);
      } else {
        this.world.removeBody(rec.body);
      }
      if (rec.debugMesh) rec.debugMesh.visible = active;
    }
  }

  public addDynamicProp(params: {
    id: string;
    label: string;
    mesh: THREE.Object3D;
    shapes: ColliderShapeSpec[];
    mass: number;
    sound: PropMaterialSound;
    position: [number, number, number];
    euler?: [number, number, number];
    linearDamping?: number;
    angularDamping?: number;
    contactShadowTex?: THREE.Texture;
    shadowParent?: THREE.Object3D;
    shadowFloorY?: number;
  }): DynamicProp {
    const body = new CANNON.Body({
      mass: params.mass,
      material: this.materials[params.sound],
      position: new CANNON.Vec3(params.position[0], params.position[1], params.position[2]),
      linearDamping: params.linearDamping ?? 0.08,
      angularDamping: params.angularDamping ?? 0.14,
      allowSleep: true,
      sleepSpeedLimit: 0.14,
      sleepTimeLimit: 0.65,
      collisionFilterGroup: GROUP_DEFAULT,
      collisionFilterMask: GROUP_DEFAULT | GROUP_PLAYER | GROUP_HELD | GROUP_RAGDOLL,
    });

    if (params.euler) {
      body.quaternion.setFromEuler(params.euler[0], params.euler[1], params.euler[2]);
    }

    const debugContainer = new THREE.Group();
    for (const spec of params.shapes) {
      const shape = buildCannonShape(spec);
      const offset = spec.offset ? new CANNON.Vec3(spec.offset[0], spec.offset[1], spec.offset[2]) : undefined;
      const orient = spec.euler
        ? new CANNON.Quaternion().setFromEuler(spec.euler[0], spec.euler[1], spec.euler[2])
        : undefined;
      body.addShape(shape, offset, orient);
      debugContainer.add(buildDebugObjectForShape(spec, 0xd8a648));
    }

    body.updateMassProperties();
    this.debugGroup.add(debugContainer);

    const record: DynamicProp = {
      id: params.id,
      label: params.label,
      mesh: params.mesh,
      body,
      sound: params.sound,
      mass: params.mass,
      approxRadius: estimateApproxRadius(params.shapes),
      lastImpactAt: 0,
      defaultPos: new THREE.Vector3(params.position[0], params.position[1], params.position[2]),
      defaultQuat: new THREE.Quaternion(
        body.quaternion.x,
        body.quaternion.y,
        body.quaternion.z,
        body.quaternion.w,
      ),
      debugMesh: debugContainer,
    };

    // Dynamic ground-projected contact shadow so rolling barrels, tipped crates & props stay physically grounded!
    if (params.contactShadowTex && params.shadowParent) {
      const sGeo = new THREE.PlaneGeometry(1, 1);
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x000000,
        alphaMap: params.contactShadowTex,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const sMesh = new THREE.Mesh(sGeo, sMat);
      sMesh.rotation.x = -Math.PI / 2;
      const baseFloorY = params.shadowFloorY ?? 0;
      sMesh.position.set(params.position[0], baseFloorY + 0.009, params.position[2]);
      sMesh.renderOrder = 1;
      params.shadowParent.add(sMesh);
      record.shadowMesh = sMesh;
      record.shadowMat = sMat;
      record.shadowFloorY = baseFloorY;
    }

    body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation }) => {
      const impact = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (impact < 0.75) return;
      const now = performance.now() / 1000;
      if (now - record.lastImpactAt < 0.11) return;
      record.lastImpactAt = now;
      this.onImpact?.(record.sound, impact, { x: body.position.x, y: body.position.y, z: body.position.z });
    });

    this.world.addBody(body);
    this.props.push(record);
    this.syncMeshFromBody(record);
    return record;
  }

  public setPropHeld(prop: DynamicProp | null, held: boolean): void {
    if (!prop) return;
    if (held) {
      prop.body.collisionFilterGroup = GROUP_HELD;
      prop.body.collisionFilterMask = GROUP_DEFAULT; // collides with room/tables/other props, NEVER fights player capsule
      prop.body.wakeUp();
    } else {
      prop.body.collisionFilterGroup = GROUP_DEFAULT;
      prop.body.collisionFilterMask = GROUP_DEFAULT | GROUP_PLAYER | GROUP_HELD | GROUP_RAGDOLL;
      prop.body.wakeUp();
    }
  }

  private syncMeshFromBody(p: DynamicProp): void {
    p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
    p.mesh.quaternion.set(
      p.body.quaternion.x,
      p.body.quaternion.y,
      p.body.quaternion.z,
      p.body.quaternion.w,
    );
    if (p.debugMesh && this.debugVisible) {
      p.debugMesh.position.copy(p.mesh.position);
      p.debugMesh.quaternion.copy(p.mesh.quaternion);
    }
    if (p.shadowMesh && p.shadowMat) {
      // Update world AABB cheaply so tipped/rolled barrels stretch their floor shadow accurately
      _shadowBox.setFromObject(p.mesh);
      const baseFloorY = p.shadowFloorY ?? 0;
      const sizeX = Math.max(0.24, _shadowBox.max.x - _shadowBox.min.x);
      const sizeZ = Math.max(0.24, _shadowBox.max.z - _shadowBox.min.z);
      const gapY = Math.max(0, _shadowBox.min.y - baseFloorY);
      const heightFade = Math.max(0, 1 - gapY / 1.45);
      const spread = 1.42 + gapY * 0.45;
      p.shadowMesh.position.set(
        (_shadowBox.min.x + _shadowBox.max.x) * 0.5,
        baseFloorY + 0.009,
        (_shadowBox.min.z + _shadowBox.max.z) * 0.5,
      );
      p.shadowMesh.scale.set(sizeX * spread, sizeZ * spread, 1);
      p.shadowMat.opacity = 0.62 * heightFade * heightFade;
      p.shadowMesh.visible = heightFade > 0.02;
    }
  }

  public resolvePlayerPosition(
    pos: THREE.Vector3,
    radius: number,
    playerHeight: number,
    playerVel: THREE.Vector3,
  ): void {
    if (this.mode === 'factory' || this.mode === 'unrecord') {
      if (pos.x < this.bounds.minX + radius) {
        pos.x = this.bounds.minX + radius;
        playerVel.x = Math.max(0, playerVel.x);
      } else if (pos.x > this.bounds.maxX - radius) {
        pos.x = this.bounds.maxX - radius;
        playerVel.x = Math.min(0, playerVel.x);
      }
      if (pos.z < this.bounds.minZ + radius) {
        pos.z = this.bounds.minZ + radius;
        playerVel.z = Math.max(0, playerVel.z);
      } else if (pos.z > this.bounds.maxZ - radius) {
        pos.z = this.bounds.maxZ - radius;
        playerVel.z = Math.min(0, playerVel.z);
      }
    } else {
      if (pos.x < this.bounds.minX + radius) {
        pos.x = this.bounds.minX + radius;
        playerVel.x = Math.max(0, playerVel.x);
      }
      const inRangeDoor = pos.z >= -7.35 && pos.z <= -3.85;
      if (pos.z <= 9.05 && pos.x > 11.45 && pos.x < 12.4 && !inRangeDoor) {
        if (pos.x < 12.0) {
          pos.x = this.bounds.maxX - radius;
          playerVel.x = Math.min(0, playerVel.x);
        }
      }
      if (pos.x > 30.2 - radius) {
        pos.x = 30.2 - radius;
        playerVel.x = Math.min(0, playerVel.x);
      }

      const inParkourDoor = pos.x >= 2.55 && pos.x <= 5.65;
      if (pos.z > 8.45 && pos.z < 9.4 && !inParkourDoor) {
        if (pos.z < 9.0) {
          pos.z = this.bounds.maxZ - radius;
          playerVel.z = Math.min(0, playerVel.z);
        } else {
          pos.z = 9.18 + radius;
          playerVel.z = Math.max(0, playerVel.z);
        }
      }

      if (pos.z > 9.05) {
        // Dedicated South Parkour Wing bounds: x ∈ [-1.6, 10.6], z ∈ [9.0, 26.8]
        if (pos.x < -1.6 + radius) {
          pos.x = -1.6 + radius;
          playerVel.x = Math.max(0, playerVel.x);
        } else if (pos.x > 10.6 - radius) {
          pos.x = 10.6 - radius;
          playerVel.x = Math.min(0, playerVel.x);
        }
        if (pos.z > 26.8 - radius) {
          pos.z = 26.8 - radius;
          playerVel.z = Math.min(0, playerVel.z);
        }
      } else if (pos.x <= 12.05) {
        if (pos.z < this.bounds.minZ + radius) {
          pos.z = this.bounds.minZ + radius;
          playerVel.z = Math.max(0, playerVel.z);
        } else if (pos.z > this.bounds.maxZ - radius && !inParkourDoor) {
          pos.z = this.bounds.maxZ - radius;
          playerVel.z = Math.min(0, playerVel.z);
        }
      } else {
        if (pos.z < -8.62 + radius) {
          pos.z = -8.62 + radius;
          playerVel.z = Math.max(0, playerVel.z);
        } else if (pos.z > -3.08 - radius) {
          pos.z = -3.08 - radius;
          playerVel.z = Math.min(0, playerVel.z);
        }
      }
    }

    const playerFeetY = pos.y - playerHeight;
    const stepClear = this.mode === 'factory' ? 0.34 : this.mode === 'unrecord' ? 0.25 : 0.1;
    for (let i = 0; i < this.staticRecords.length; i++) {
      const c = this.staticRecords[i];
      if (!c.active) continue;
      if (playerFeetY >= c.maxY - stepClear || pos.y <= c.minY + 0.05) continue;

      const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          const nx = dx / dist;
          const nz = dz / dist;
          pos.x += nx * push;
          pos.z += nz * push;
          const vn = playerVel.x * nx + playerVel.z * nz;
          if (vn < 0) {
            playerVel.x -= vn * nx;
            playerVel.z -= vn * nz;
          }
        } else {
          const dl = Math.abs(pos.x - c.minX);
          const dr = Math.abs(c.maxX - pos.x);
          const dt = Math.abs(c.minZ - pos.z);
          const db = Math.abs(c.maxZ - pos.z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) pos.x = c.minX - radius;
          else if (m === dr) pos.x = c.maxX + radius;
          else if (m === dt) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
  }

  /**
   * Returns highest solid horizontal top surface directly beneath the player's footprint
   * that is reachable by standing / stepping up (default 0.42m).
   */
  public getSupportHeight(
    x: number,
    z: number,
    feetY: number,
    radius: number,
    stepUp = 0.42,
  ): number {
    let supportY = 0;
    const footR = radius * 0.78;
    for (let i = 0; i < this.staticRecords.length; i++) {
      const c = this.staticRecords[i];
      if (!c.active) continue;
      if (c.maxY <= supportY || c.maxY > feetY + stepUp) continue;
      if (c.maxY > this.bounds.ceilingY - 0.15) continue;
      if (
        x + footR >= c.minX &&
        x - footR <= c.maxX &&
        z + footR >= c.minZ &&
        z - footR <= c.maxZ
      ) {
        supportY = c.maxY;
      }
    }
    return supportY;
  }

  /**
   * Returns lowest overhead solid obstacle bottom directly above the player's waist/chest
   * (used to stop standing up inside low slide-under ducts).
   */
  public ceilingClearanceAt(x: number, z: number, feetY: number, radius: number): number {
    let minCeil =
      this.mode === 'factory' || this.mode === 'unrecord'
        ? this.bounds.ceilingY
        : z > 9.05
          ? 5.02
          : this.bounds.ceilingY;
    const headR = radius * 0.72;
    for (let i = 0; i < this.staticRecords.length; i++) {
      const c = this.staticRecords[i];
      if (!c.active) continue;
      if (c.minY < feetY + 0.52 || c.minY >= minCeil) continue;
      if (
        x + headR >= c.minX &&
        x - headR <= c.maxX &&
        z + headR >= c.minZ &&
        z - headR <= c.maxZ
      ) {
        minCeil = c.minY;
      }
    }
    return minCeil;
  }

  /**
   * Probes directly ahead for a vaultable barrier or mantleable elevated ledge.
   */
  public detectVaultOrMantle(
    pos: THREE.Vector3,
    eyeH: number,
    forward: THREE.Vector3,
    radius = 0.38,
  ): VaultMantleCandidate | null {
    const feetY = pos.y - eyeH;
    const fwdX = forward.x;
    const fwdZ = forward.z;
    const fLen = Math.hypot(fwdX, fwdZ);
    if (fLen < 0.01) return null;
    const nx = fwdX / fLen;
    const nz = fwdZ / fLen;

    const probeDistances = [0.62, 0.96, 1.24];
    let best: VaultMantleCandidate | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.staticRecords.length; i++) {
      const c = this.staticRecords[i];
      if (!c.active) continue;
      const relTop = c.maxY - feetY;
      // Ignore floors/low steps and full walls touching ceiling
      if (relTop < 0.48 || relTop > 2.08) continue;
      if (c.maxY > this.bounds.ceilingY - 0.9) continue;

      let hitDist = -1;
      for (const d of probeDistances) {
        const px = pos.x + nx * d;
        const pz = pos.z + nz * d;
        if (px >= c.minX - 0.14 && px <= c.maxX + 0.14 && pz >= c.minZ - 0.14 && pz <= c.maxZ + 0.14) {
          hitDist = d;
          break;
        }
      }
      if (hitDist < 0) continue;

      // Measure horizontal thickness of obstacle along player's forward axis
      const thickness = Math.abs(nx) > Math.abs(nz) ? c.maxX - c.minX : c.maxZ - c.minZ;
      const isLowHurdle = relTop >= 0.48 && relTop <= 1.18 && thickness <= 0.85;

      // Verify headroom above target top
      const ceilAbove = this.ceilingClearanceAt(
        pos.x + nx * (hitDist + 0.25),
        pos.z + nz * (hitDist + 0.25),
        c.maxY,
        radius,
      );
      if (ceilAbove - c.maxY < 1.15) continue;

      if (isLowHurdle) {
        // Compute landing spot cleanly on far side of barrier
        const farDist = hitDist + thickness + 0.58;
        const lx = pos.x + nx * farDist;
        const lz = pos.z + nz * farDist;
        const landSupportY = this.getSupportHeight(lx, lz, c.maxY + 0.1, radius, 0.25);
        const mx = pos.x + nx * (hitDist + thickness * 0.18);
        const mz = pos.z + nz * (hitDist + thickness * 0.18);
        const score = hitDist;
        if (score < bestScore) {
          bestScore = score;
          best = {
            kind: 'vault',
            targetTopY: c.maxY,
            midPos: new THREE.Vector3(mx, c.maxY + 0.18, mz),
            landingPos: new THREE.Vector3(lx, landSupportY, lz),
            obstacleRec: c,
          };
        }
      } else if (relTop >= 0.56 && relTop <= 2.08) {
        // Mantle onto top edge of elevated platform / crate
        const lx = Math.max(c.minX + 0.34, Math.min(c.maxX - 0.34, pos.x + nx * (hitDist + 0.44)));
        const lz = Math.max(c.minZ + 0.34, Math.min(c.maxZ - 0.34, pos.z + nz * (hitDist + 0.44)));
        const mx = Math.max(c.minX - 0.08, Math.min(c.maxX + 0.08, pos.x + nx * 0.36));
        const mz = Math.max(c.minZ - 0.08, Math.min(c.maxZ + 0.08, pos.z + nz * 0.36));
        const score = hitDist + 0.15;
        if (score < bestScore) {
          bestScore = score;
          best = {
            kind: 'mantle',
            targetTopY: c.maxY,
            midPos: new THREE.Vector3(mx, c.maxY + 0.05, mz),
            landingPos: new THREE.Vector3(lx, c.maxY, lz),
            obstacleRec: c,
          };
        }
      }
    }
    return best;
  }

  public step(
    dt: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    playerHeight: number,
    heldPropId: string | null,
    holdTarget: THREE.Vector3 | null,
    holdCameraQuat: THREE.Quaternion | null,
  ): void {
    const safeDt = Math.min(dt, 0.05);

    // Sync kinematic player capsule position AND real linear velocity so cannon-es transfers momentum!
    if (this.playerActive) {
      const playerCenterY = Math.max(0.82, playerPos.y - playerHeight * 0.5);
      this.playerBody.position.set(playerPos.x, playerCenterY, playerPos.z);
      this.playerBody.velocity.set(playerVel.x, 0, playerVel.z);
    }

    // Wake nearby sleeping props and apply realistic directional contact kick when the player walks into them
    const playerSpeed = this.playerActive ? Math.hypot(playerVel.x, playerVel.z) : 0;
    for (let i = 0; i < this.props.length; i++) {
      if (!this.playerActive) break;
      const p = this.props[i];
      if (p.id === heldPropId) continue;
      const dx = p.body.position.x - playerPos.x;
      const dz = p.body.position.z - playerPos.z;
      const hitDist = p.approxRadius + 0.44;
      const distSq = dx * dx + dz * dz;
      const vertClose = p.body.position.y < playerPos.y + 0.2;
      if (distSq < hitDist * hitDist && vertClose) {
        p.body.wakeUp();
        if (playerSpeed > 0.35 && distSq > 1e-5) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          // How strongly the player is walking INTO the object
          const approach = playerVel.x * nx + playerVel.z * nz;
          if (approach > 0.15) {
            const massScale = Math.min(1.0, p.mass * 0.12 + 0.3);
            const impulseStrength = Math.min(approach * 2.2, 7.5) * safeDt * 18 * massScale;
            // Apply impulse slightly above center for tall objects so drums/crates realistically tip over!
            const relY = p.mass > 10 ? 0.18 : 0.06;
            p.body.applyImpulse(
              new CANNON.Vec3(nx * impulseStrength, Math.min(0.45, impulseStrength * 0.08), nz * impulseStrength),
              new CANNON.Vec3(0, relY, 0),
            );
          }
        }
      }
    }

    // Smooth velocity-driven spring for grabbed object (feels crisp like Half-Life 2 / Tarkov!)
    if (heldPropId && holdTarget) {
      const held = this.props.find((p) => p.id === heldPropId);
      if (held) {
        held.body.wakeUp();
        const dx = holdTarget.x - held.body.position.x;
        const dy = holdTarget.y - held.body.position.y;
        const dz = holdTarget.z - held.body.position.z;
        const maxSpeed = 14;
        const stiffness = 13.5;
        held.body.velocity.set(
          Math.max(-maxSpeed, Math.min(maxSpeed, dx * stiffness)),
          Math.max(-maxSpeed, Math.min(maxSpeed, dy * stiffness)),
          Math.max(-maxSpeed, Math.min(maxSpeed, dz * stiffness)),
        );
        held.body.angularVelocity.scale(0.84, held.body.angularVelocity);
        if (holdCameraQuat) {
          _tmpQuat.set(
            held.body.quaternion.x,
            held.body.quaternion.y,
            held.body.quaternion.z,
            held.body.quaternion.w,
          );
          _tmpVec.set(0, 1, 0).applyQuaternion(_tmpQuat);
          held.body.torque.x += -_tmpVec.z * held.mass * 0.85;
          held.body.torque.z += _tmpVec.x * held.mass * 0.85;
        }
      }
    }

    // Fixed-timestep simulation accumulator (60 Hz)
    this.accumulator += safeDt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this.world.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (this.accumulator > FIXED_DT * 2) this.accumulator = 0;

    for (let i = 0; i < this.props.length; i++) {
      this.syncMeshFromBody(this.props[i]);
    }
  }

  public throwProp(prop: DynamicProp, direction: THREE.Vector3): void {
    this.setPropHeld(prop, false);
    const speed = Math.max(7.2, Math.min(13.5, 11.2 / Math.sqrt(Math.max(0.7, prop.mass * 0.22))));
    prop.body.velocity.set(direction.x * speed, direction.y * speed + 1.85, direction.z * speed);
    prop.body.angularVelocity.set(
      (Math.random() - 0.5) * 4.5,
      (Math.random() - 0.5) * 3.5,
      (Math.random() - 0.5) * 4.5,
    );
  }

  public applyBulletImpulse(
    prop: DynamicProp,
    worldPoint: THREE.Vector3,
    direction: THREE.Vector3,
    strength: number,
  ): void {
    prop.body.wakeUp();
    const imp = new CANNON.Vec3(
      direction.x * strength,
      direction.y * strength + strength * 0.14,
      direction.z * strength,
    );
    const rel = new CANNON.Vec3(
      worldPoint.x - prop.body.position.x,
      worldPoint.y - prop.body.position.y,
      worldPoint.z - prop.body.position.z,
    );
    prop.body.applyImpulse(imp, rel);
  }

  public resetProps(): void {
    for (const p of this.props) {
      this.setPropHeld(p, false);
      p.body.position.set(p.defaultPos.x, p.defaultPos.y, p.defaultPos.z);
      p.body.quaternion.set(p.defaultQuat.x, p.defaultQuat.y, p.defaultQuat.z, p.defaultQuat.w);
      p.body.velocity.setZero();
      p.body.angularVelocity.setZero();
      p.body.force.setZero();
      p.body.torque.setZero();
      p.body.wakeUp();
      this.syncMeshFromBody(p);
    }
  }

  public dispose(): void {
    this.debugGroup.traverse((obj) => {
      if ((obj as THREE.LineSegments).isLineSegments) {
        (obj as THREE.LineSegments).geometry.dispose();
        const m = (obj as THREE.LineSegments).material as THREE.Material;
        m.dispose();
      }
    });
    for (const p of this.props) {
      if (p.shadowMesh) {
        p.shadowMesh.geometry.dispose();
        p.shadowMesh.removeFromParent();
      }
      if (p.shadowMat) p.shadowMat.dispose();
    }
  }
}
