import * as THREE from 'three';
import { loadModernArchImage } from './textures';
import { TrackFn } from './unrecordProps';

export type ModernArchKey =
  | 'brick_wall'
  | 'bunker_wall'
  | 'ceiling_concrete'
  | 'concrete_floor'
  | 'crate_wood'
  | 'factory_corr_blue'
  | 'factory_corr_red'
  | 'factory_dado'
  | 'factory_grate'
  | 'factory_office_wood'
  | 'galvanized_steel'
  | 'med_tile'
  | 'olive_steel'
  | 'pillar_concrete'
  | 'rusted_metal'
  | 'workbench_wood';

export interface ModernArchMatOptions {
  color?: number;
  repeatX?: number;
  repeatY?: number;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  side?: THREE.Side;
  anisotropy?: number;
}

/**
 * Creates a MeshStandardMaterial backed by the repo's real PBR texture pack
 * under /public/textures/modernarch/ (_map.webp, _normal.webp, _rough.webp).
 * Starts immediately with a neutral fallback tint so there are no black frames,
 * then upgrades to the full PBR texture triplet once decoded from cache/disk.
 */
export function createModernArchMaterial(
  key: ModernArchKey,
  track: TrackFn,
  opts: ModernArchMatOptions = {},
): THREE.MeshStandardMaterial {
  const rx = opts.repeatX ?? 1;
  const ry = opts.repeatY ?? 1;
  const anisotropy = opts.anisotropy ?? 8;
  const mat = track(
    new THREE.MeshStandardMaterial({
      color: opts.color ?? 0xffffff,
      roughness: opts.roughness ?? 0.88,
      metalness: opts.metalness ?? 0.04,
      side: opts.side ?? THREE.FrontSide,
    }),
  );

  const base = `/textures/modernarch/${key}`;
  void Promise.all([
    loadModernArchImage(`${base}_map.webp`),
    loadModernArchImage(`${base}_normal.webp`),
    loadModernArchImage(`${base}_rough.webp`),
  ]).then(([mapImg, normImg, roughImg]) => {
    const setup = (img: HTMLImageElement, isColor: boolean): THREE.Texture => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(rx, ry);
      tex.anisotropy = anisotropy;
      tex.needsUpdate = true;
      return track(tex);
    };

    let changed = false;
    if (mapImg) {
      mat.map = setup(mapImg, true);
      changed = true;
    }
    if (normImg) {
      mat.normalMap = setup(normImg, false);
      const ns = opts.normalScale ?? 0.9;
      mat.normalScale.set(ns, ns);
      changed = true;
    }
    if (roughImg) {
      mat.roughnessMap = setup(roughImg, false);
      mat.roughness = 1.0;
      changed = true;
    }
    if (changed) {
      mat.needsUpdate = true;
    }
  });

  return mat;
}
