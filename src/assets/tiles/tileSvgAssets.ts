import type { TileKind } from '../../engine/types.ts';

import m1Url from './svg/1m.svg';
import m2Url from './svg/2m.svg';
import m3Url from './svg/3m.svg';
import m4Url from './svg/4m.svg';
import m5Url from './svg/5m.svg';
import m6Url from './svg/6m.svg';
import m7Url from './svg/7m.svg';
import m8Url from './svg/8m.svg';
import m9Url from './svg/9m.svg';

import p1Url from './svg/1p.svg';
import p2Url from './svg/2p.svg';
import p3Url from './svg/3p.svg';
import p4Url from './svg/4p.svg';
import p5Url from './svg/5p.svg';
import p6Url from './svg/6p.svg';
import p7Url from './svg/7p.svg';
import p8Url from './svg/8p.svg';
import p9Url from './svg/9p.svg';

import s1Url from './svg/1s.svg';
import s2Url from './svg/2s.svg';
import s3Url from './svg/3s.svg';
import s4Url from './svg/4s.svg';
import s5Url from './svg/5s.svg';
import s6Url from './svg/6s.svg';
import s7Url from './svg/7s.svg';
import s8Url from './svg/8s.svg';
import s9Url from './svg/9s.svg';

import z1Url from './svg/z1.svg';
import z2Url from './svg/z2.svg';
import z3Url from './svg/z3.svg';
import z4Url from './svg/z4.svg';
import z5Url from './svg/z5.svg';
import z6Url from './svg/z6.svg';
import z7Url from './svg/z7.svg';

export const TILE_SVG_URLS: readonly string[] = [
  m1Url,
  m2Url,
  m3Url,
  m4Url,
  m5Url,
  m6Url,
  m7Url,
  m8Url,
  m9Url,
  p1Url,
  p2Url,
  p3Url,
  p4Url,
  p5Url,
  p6Url,
  p7Url,
  p8Url,
  p9Url,
  s1Url,
  s2Url,
  s3Url,
  s4Url,
  s5Url,
  s6Url,
  s7Url,
  s8Url,
  s9Url,
  z1Url,
  z2Url,
  z3Url,
  z4Url,
  z5Url,
  z6Url,
  z7Url,
];

export function getTileSvgUrl(kind: TileKind): string {
  return TILE_SVG_URLS[kind] ?? z7Url;
}
