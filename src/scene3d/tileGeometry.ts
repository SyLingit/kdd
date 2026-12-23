import * as THREE from 'three';
import type { TileKind } from '../engine/types.ts';
import {
  getJadeBackTexture,
  getTileFaceTexture,
  getTingBadgeTexture,
} from './tileTextures.ts';

export const TILE_W = 0.86;
export const TILE_H = 1.18;
export const TILE_D = 0.54;

interface SharedAssets {
  ivoryGeo: THREE.ExtrudeGeometry;
  jadeGeo: THREE.ExtrudeGeometry;
  facePlaneGeo: THREE.PlaneGeometry;
  backPlaneGeo: THREE.PlaneGeometry;
  ivoryMat: THREE.MeshStandardMaterial;
  ivoryDimMat: THREE.MeshStandardMaterial;
  jadeMat: THREE.MeshStandardMaterial;
  jadeDimMat: THREE.MeshStandardMaterial;
  goldHighlightMat: THREE.MeshStandardMaterial;
  sameTileGlowGeo: THREE.ShapeGeometry;
  sameTileGlowMat: THREE.MeshBasicMaterial;
  tingBadgeMat: THREE.SpriteMaterial;
}

let shared: SharedAssets | null = null;

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function getSharedAssets(): SharedAssets {
  if (shared) return shared;

  const shape = createRoundedRectShape(TILE_W - 0.08, TILE_H - 0.08, 0.065);

  // 前部象牙白瓷身（沿 Z: -0.06 -> +0.25，经 bevel 后到达 +0.27）
  const ivoryGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.27,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 6,
  });
  ivoryGeo.translate(0, 0, -0.04);

  // 后部翡翠玉背壳（沿 Z: -0.25 -> -0.04）
  const jadeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 6,
  });
  jadeGeo.translate(0, 0, -0.23);

  const facePlaneGeo = new THREE.PlaneGeometry(TILE_W * 0.92, TILE_H * 0.92);
  const backPlaneGeo = new THREE.PlaneGeometry(TILE_W * 0.92, TILE_H * 0.92);

  const ivoryMat = new THREE.MeshStandardMaterial({
    color: 0xfbf5e6,
    roughness: 0.2,
    metalness: 0.02,
  });
  const ivoryDimMat = new THREE.MeshStandardMaterial({
    color: 0xcbc3b0,
    roughness: 0.35,
    metalness: 0.02,
  });
  const jadeMat = new THREE.MeshStandardMaterial({
    color: 0x108057,
    roughness: 0.24,
    metalness: 0.08,
  });
  const jadeDimMat = new THREE.MeshStandardMaterial({
    color: 0x0b5f40,
    roughness: 0.36,
    metalness: 0.05,
  });
  const goldHighlightMat = new THREE.MeshStandardMaterial({
    color: 0xffd766,
    emissive: 0xd97706,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.7,
  });
  const sameTileGlowGeo = new THREE.ShapeGeometry(shape, 6);
  const sameTileGlowMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const tingBadgeMat = new THREE.SpriteMaterial({
    map: getTingBadgeTexture(),
    depthTest: false,
    depthWrite: false,
  });

  shared = {
    ivoryGeo,
    jadeGeo,
    facePlaneGeo,
    backPlaneGeo,
    ivoryMat,
    ivoryDimMat,
    jadeMat,
    jadeDimMat,
    goldHighlightMat,
    sameTileGlowGeo,
    sameTileGlowMat,
    tingBadgeMat,
  };
  return shared;
}

const faceMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getFaceMaterial(
  kind: TileKind,
  dimmed: boolean,
  anisotropy: number
): THREE.MeshStandardMaterial {
  const key = `${kind}:${dimmed ? 1 : 0}`;
  const existing = faceMatCache.get(key);
  if (existing) return existing;

  const mat = new THREE.MeshStandardMaterial({
    map: getTileFaceTexture(kind, anisotropy),
    color: dimmed ? 0xc2b9a5 : 0xffffff,
    roughness: 0.38,
    metalness: 0.02,
  });
  faceMatCache.set(key, mat);
  return mat;
}

const backMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getBackMaterial(
  isTingSeal: boolean,
  anisotropy: number
): THREE.MeshStandardMaterial {
  const key = isTingSeal ? 'ting' : 'normal';
  const existing = backMatCache.get(key);
  if (existing) return existing;

  const mat = new THREE.MeshStandardMaterial({
    map: getJadeBackTexture(isTingSeal, anisotropy),
    roughness: 0.22,
    metalness: 0.08,
  });
  backMatCache.set(key, mat);
  return mat;
}

export interface CreateTileMeshOptions {
  showFace?: boolean;
  isTingSeal?: boolean;
  dimmed?: boolean;
  tingBadge?: boolean;
  anisotropy?: number;
  castShadow?: boolean;
}

export function createTileMesh(
  kind: TileKind,
  options: CreateTileMeshOptions = {}
): THREE.Group {
  const {
    showFace = true,
    isTingSeal = false,
    dimmed = false,
    tingBadge = false,
    anisotropy = 8,
    castShadow = true,
  } = options;

  const assets = getSharedAssets();
  const group = new THREE.Group();

  const ivory = new THREE.Mesh(
    assets.ivoryGeo,
    dimmed ? assets.ivoryDimMat : assets.ivoryMat
  );
  ivory.castShadow = castShadow;
  ivory.receiveShadow = true;
  group.add(ivory);

  const jade = new THREE.Mesh(
    assets.jadeGeo,
    dimmed ? assets.jadeDimMat : assets.jadeMat
  );
  jade.castShadow = castShadow;
  jade.receiveShadow = true;
  group.add(jade);

  if (showFace) {
    const facePlane = new THREE.Mesh(
      assets.facePlaneGeo,
      getFaceMaterial(kind, dimmed, anisotropy)
    );
    facePlane.position.z = 0.273;
    facePlane.receiveShadow = true;
    group.add(facePlane);
  }

  // 背面贴图（倒扣牌/牌墙/暗杠显示玉背花纹或“听”印章）
  const backPlane = new THREE.Mesh(
    assets.backPlaneGeo,
    getBackMaterial(isTingSeal, anisotropy)
  );
  backPlane.position.z = -0.273;
  backPlane.rotation.y = Math.PI;
  backPlane.receiveShadow = true;
  group.add(backPlane);

  if (tingBadge) {
    const sprite = new THREE.Sprite(assets.tingBadgeMat);
    sprite.scale.set(0.36, 0.36, 1);
    sprite.position.set(TILE_W * 0.36, TILE_H * 0.48, 0.32);
    sprite.renderOrder = 20;
    group.add(sprite);
  }

  return group;
}

export function getHighlightRimMaterial(): THREE.MeshStandardMaterial {
  return getSharedAssets().goldHighlightMat;
}

/**
 * 为公开明牌叠加无边框的淡天青柔光覆层（默认隐藏，点选同牌时零重建切换显隐）
 */
export function attachSameTileGlowOverlay(tileMesh: THREE.Group): THREE.Mesh {
  const assets = getSharedAssets();
  const overlay = new THREE.Mesh(assets.sameTileGlowGeo, assets.sameTileGlowMat);
  overlay.position.z = 0.278;
  overlay.visible = false;
  overlay.renderOrder = 5;
  tileMesh.add(overlay);
  return overlay;
}

export function disposeSharedTileResources(): void {
  if (shared) {
    shared.ivoryGeo.dispose();
    shared.jadeGeo.dispose();
    shared.facePlaneGeo.dispose();
    shared.backPlaneGeo.dispose();
    shared.ivoryMat.dispose();
    shared.ivoryDimMat.dispose();
    shared.jadeMat.dispose();
    shared.jadeDimMat.dispose();
    shared.goldHighlightMat.dispose();
    shared.sameTileGlowGeo.dispose();
    shared.sameTileGlowMat.dispose();
    shared.tingBadgeMat.dispose();
    shared = null;
  }
  for (const m of faceMatCache.values()) m.dispose();
  faceMatCache.clear();
  for (const m of backMatCache.values()) m.dispose();
  backMatCache.clear();
}
