import * as THREE from 'three';
import { getReservedWallCount } from '../engine/tiles.ts';
import type { SeatIndex, TileKind, Wind } from '../engine/types.ts';
import { WIND_LABELS } from '../ui/constants/players.ts';

const TEX_W = 256;
const TEX_H = 340;
const TEX_SCALE = 2; // 512×680 高清纹理

const WAN_NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;
const HONOR_CHARS = ['東', '南', '西', '北', '中', '發', '白'] as const;

const C_BLUE = '#102e6b';
const C_GREEN = '#086c3b';
const C_RED = '#c41414';
const C_INK = '#0e172a';
const C_GOLD = '#c98a18';

const faceCache = new Map<TileKind, THREE.CanvasTexture>();
let jadeBackNormal: THREE.CanvasTexture | null = null;
let jadeBackTing: THREE.CanvasTexture | null = null;
let tingBadgeTex: THREE.CanvasTexture | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建 2D Canvas 上下文');
  }
  return [canvas, ctx];
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawDot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fffdf7';
  ctx.lineWidth = Math.max(3, r * 0.17);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#fffdf7';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.17, 0, Math.PI * 2);
  ctx.fill();
}

function drawBamboo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  h: number,
  color: string,
  w = 24,
  rotateDeg = 0
): void {
  ctx.save();
  ctx.translate(cx, topY + h / 2);
  if (rotateDeg !== 0) {
    ctx.rotate((rotateDeg * Math.PI) / 180);
  }
  const y0 = -h / 2;

  ctx.fillStyle = color;
  drawRoundedRectPath(ctx, -w / 2, y0, w, h, w * 0.42);
  ctx.fill();

  // 竹竿高光
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.14, y0 + 8);
  ctx.lineTo(-w * 0.14, y0 + h - 8);
  ctx.stroke();

  // 中间竹节环
  drawRoundedRectPath(ctx, -w * 0.68, -4.5, w * 1.36, 9, 4);
  ctx.fill();
  ctx.strokeStyle = '#fffdf7';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-w * 0.56, 0);
  ctx.lineTo(w * 0.56, 0);
  ctx.stroke();

  // 两端节环
  drawRoundedRectPath(ctx, -w * 0.64, y0 + 1, w * 1.28, 8.5, 3.5);
  ctx.fill();
  drawRoundedRectPath(ctx, -w * 0.64, y0 + h - 9.5, w * 1.28, 8.5, 3.5);
  ctx.fill();

  ctx.restore();
}

function drawYaojiBird(ctx: CanvasRenderingContext2D): void {
  // 底部竹枝
  ctx.strokeStyle = C_GREEN;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 260);
  ctx.quadraticCurveTo(124, 234, 206, 268);
  ctx.stroke();

  ctx.fillStyle = C_GREEN;
  ctx.beginPath();
  ctx.ellipse(68, 234, 15, 7, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(190, 240, 14, 7, 0.7, 0, Math.PI * 2);
  ctx.fill();

  // 尾羽
  ctx.fillStyle = C_BLUE;
  ctx.beginPath();
  ctx.moveTo(98, 202);
  ctx.quadraticCurveTo(54, 238, 52, 296);
  ctx.quadraticCurveTo(82, 262, 108, 218);
  ctx.fill();

  ctx.fillStyle = C_GREEN;
  ctx.beginPath();
  ctx.moveTo(106, 210);
  ctx.quadraticCurveTo(82, 254, 82, 304);
  ctx.quadraticCurveTo(108, 270, 124, 222);
  ctx.fill();

  // 躯干
  ctx.fillStyle = C_GREEN;
  ctx.beginPath();
  ctx.ellipse(128, 174, 40, 52, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#eef8e8';
  ctx.beginPath();
  ctx.ellipse(137, 178, 25, 35, 0, 0, Math.PI * 2);
  ctx.fill();

  // 翅膀
  ctx.fillStyle = C_BLUE;
  ctx.beginPath();
  ctx.moveTo(96, 154);
  ctx.quadraticCurveTo(140, 144, 152, 200);
  ctx.quadraticCurveTo(112, 210, 96, 154);
  ctx.fill();

  ctx.strokeStyle = C_GOLD;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(105, 164);
  ctx.quadraticCurveTo(132, 164, 140, 188);
  ctx.stroke();

  // 头部与红冠
  ctx.fillStyle = C_GREEN;
  ctx.beginPath();
  ctx.arc(132, 98, 32, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = C_RED;
  ctx.beginPath();
  ctx.moveTo(114, 72);
  ctx.quadraticCurveTo(124, 42, 144, 58);
  ctx.quadraticCurveTo(154, 46, 158, 72);
  ctx.closePath();
  ctx.fill();

  // 眼睛与金喙
  ctx.fillStyle = '#fffdf7';
  ctx.beginPath();
  ctx.arc(145, 93, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C_INK;
  ctx.beginPath();
  ctx.arc(147, 93, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = C_GOLD;
  ctx.beginPath();
  ctx.moveTo(162, 93);
  ctx.lineTo(198, 104);
  ctx.lineTo(160, 113);
  ctx.closePath();
  ctx.fill();

  // 胸口朱砂点与爪子
  ctx.fillStyle = C_RED;
  ctx.beginPath();
  ctx.arc(136, 148, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = C_GOLD;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(118, 222);
  ctx.lineTo(114, 250);
  ctx.moveTo(140, 222);
  ctx.lineTo(144, 250);
  ctx.stroke();
}

function drawTileFace(ctx: CanvasRenderingContext2D, kind: TileKind): void {
  // 高对比瓷白底色微渐变
  const grad = ctx.createLinearGradient(0, 0, 0, TEX_H);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#f8f3e8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  // 微弱内雕刻边框
  ctx.strokeStyle = 'rgba(180, 165, 130, 0.25)';
  ctx.lineWidth = 4;
  drawRoundedRectPath(ctx, 10, 10, TEX_W - 20, TEX_H - 20, 14);
  ctx.stroke();

  if (kind < 9) {
    // 万子（加微描边增粗，确保斜视角下清晰厚实）
    const numeral = WAN_NUMERALS[kind]!;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;

    ctx.fillStyle = C_INK;
    ctx.strokeStyle = C_INK;
    ctx.font = "900 120px 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif";
    ctx.strokeText(numeral, TEX_W / 2, 100);
    ctx.fillText(numeral, TEX_W / 2, 100);

    ctx.fillStyle = C_RED;
    ctx.strokeStyle = C_RED;
    ctx.font = "900 130px 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif";
    ctx.strokeText('萬', TEX_W / 2, 240);
    ctx.fillText('萬', TEX_W / 2, 240);
    return;
  }

  if (kind < 18) {
    // 筒子
    const rank = kind - 9 + 1;
    switch (rank) {
      case 1: {
        ctx.fillStyle = C_BLUE;
        ctx.beginPath();
        ctx.arc(128, 170, 92, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffdf7';
        ctx.beginPath();
        ctx.arc(128, 170, 76, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = C_GREEN;
        ctx.beginPath();
        ctx.arc(128, 170, 65, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.fillStyle = i % 2 === 0 ? '#fffdf7' : C_GOLD;
          ctx.beginPath();
          ctx.arc(128 + Math.cos(a) * 45, 170 + Math.sin(a) * 45, 11, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = C_RED;
        ctx.beginPath();
        ctx.arc(128, 170, 31, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffdf7';
        ctx.beginPath();
        ctx.arc(128, 170, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = C_RED;
        ctx.beginPath();
        ctx.arc(128, 170, 7, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 2:
        drawDot(ctx, 128, 98, 44, C_GREEN);
        drawDot(ctx, 128, 242, 44, C_BLUE);
        break;
      case 3:
        drawDot(ctx, 76, 86, 36, C_GREEN);
        drawDot(ctx, 128, 170, 36, C_RED);
        drawDot(ctx, 180, 254, 36, C_BLUE);
        break;
      case 4:
        drawDot(ctx, 82, 102, 36, C_BLUE);
        drawDot(ctx, 174, 102, 36, C_GREEN);
        drawDot(ctx, 82, 238, 36, C_GREEN);
        drawDot(ctx, 174, 238, 36, C_BLUE);
        break;
      case 5:
        drawDot(ctx, 76, 86, 33, C_BLUE);
        drawDot(ctx, 180, 86, 33, C_GREEN);
        drawDot(ctx, 128, 170, 33, C_RED);
        drawDot(ctx, 76, 254, 33, C_GREEN);
        drawDot(ctx, 180, 254, 33, C_BLUE);
        break;
      case 6:
        drawDot(ctx, 82, 72, 31, C_GREEN);
        drawDot(ctx, 174, 72, 31, C_GREEN);
        drawDot(ctx, 82, 182, 31, C_RED);
        drawDot(ctx, 174, 182, 31, C_RED);
        drawDot(ctx, 82, 266, 31, C_RED);
        drawDot(ctx, 174, 266, 31, C_RED);
        break;
      case 7:
        drawDot(ctx, 72, 64, 27, C_GREEN);
        drawDot(ctx, 128, 94, 27, C_GREEN);
        drawDot(ctx, 184, 124, 27, C_GREEN);
        drawDot(ctx, 82, 200, 30, C_RED);
        drawDot(ctx, 174, 200, 30, C_RED);
        drawDot(ctx, 82, 276, 30, C_RED);
        drawDot(ctx, 174, 276, 30, C_RED);
        break;
      case 8:
        for (const cy of [64, 134, 206, 276]) {
          drawDot(ctx, 82, cy, 28, C_BLUE);
          drawDot(ctx, 174, cy, 28, C_BLUE);
        }
        break;
      default:
        [68, 170, 272].forEach((cy, row) => {
          const color = row === 0 ? C_GREEN : row === 1 ? C_RED : C_BLUE;
          drawDot(ctx, 62, cy, 26, color);
          drawDot(ctx, 128, cy, 26, color);
          drawDot(ctx, 194, cy, 26, color);
        });
    }
    return;
  }

  if (kind < 27) {
    // 条子
    const rank = kind - 18 + 1;
    switch (rank) {
      case 1:
        drawYaojiBird(ctx);
        break;
      case 2:
        drawBamboo(ctx, 128, 46, 106, C_GREEN, 28);
        drawBamboo(ctx, 128, 186, 106, C_BLUE, 28);
        break;
      case 3:
        drawBamboo(ctx, 128, 46, 106, C_GREEN, 26);
        drawBamboo(ctx, 82, 186, 106, C_BLUE, 26);
        drawBamboo(ctx, 174, 186, 106, C_GREEN, 26);
        break;
      case 4:
        drawBamboo(ctx, 82, 46, 106, C_BLUE, 26);
        drawBamboo(ctx, 174, 46, 106, C_GREEN, 26);
        drawBamboo(ctx, 82, 186, 106, C_GREEN, 26);
        drawBamboo(ctx, 174, 186, 106, C_BLUE, 26);
        break;
      case 5:
        drawBamboo(ctx, 64, 46, 102, C_GREEN, 24);
        drawBamboo(ctx, 192, 46, 102, C_BLUE, 24);
        drawBamboo(ctx, 128, 118, 102, C_RED, 24);
        drawBamboo(ctx, 64, 190, 102, C_BLUE, 24);
        drawBamboo(ctx, 192, 190, 102, C_GREEN, 24);
        break;
      case 6:
        for (const x of [68, 128, 188]) {
          drawBamboo(ctx, x, 46, 106, C_GREEN, 24);
          drawBamboo(ctx, x, 186, 106, C_GREEN, 24);
        }
        break;
      case 7:
        drawBamboo(ctx, 128, 32, 82, C_RED, 23);
        [68, 128, 188].forEach((x, idx) => {
          drawBamboo(ctx, x, 128, 80, C_GREEN, 23);
          drawBamboo(ctx, x, 224, 80, idx === 1 ? C_BLUE : C_GREEN, 23);
        });
        break;
      case 8:
        drawBamboo(ctx, 60, 46, 104, C_GREEN, 22);
        drawBamboo(ctx, 196, 46, 104, C_GREEN, 22);
        drawBamboo(ctx, 98, 50, 100, C_BLUE, 21, 24);
        drawBamboo(ctx, 158, 50, 100, C_BLUE, 21, -24);

        drawBamboo(ctx, 60, 188, 104, C_GREEN, 22);
        drawBamboo(ctx, 196, 188, 104, C_GREEN, 22);
        drawBamboo(ctx, 98, 188, 100, C_BLUE, 21, -24);
        drawBamboo(ctx, 158, 188, 100, C_BLUE, 21, 24);
        break;
      default:
        [64, 128, 192].forEach((x, col) => {
          const c = col === 1 ? C_RED : col === 2 ? C_BLUE : C_GREEN;
          drawBamboo(ctx, x, 34, 80, c, 22);
          drawBamboo(ctx, x, 130, 80, c, 22);
          drawBamboo(ctx, x, 226, 80, c, 22);
        });
    }
    return;
  }

  // 字牌
  if (kind === 33) {
    ctx.strokeStyle = C_BLUE;
    ctx.lineWidth = 12;
    drawRoundedRectPath(ctx, 42, 46, TEX_W - 84, TEX_H - 92, 14);
    ctx.stroke();

    ctx.lineWidth = 5;
    drawRoundedRectPath(ctx, 60, 64, TEX_W - 120, TEX_H - 128, 8);
    ctx.stroke();

    // 四角回纹
    ctx.lineWidth = 5;
    const corners: Array<[number, number, number, number]> = [
      [60, 94, 90, 64],
      [196, 94, 166, 64],
      [60, 246, 90, 276],
      [196, 246, 166, 276],
    ];
    for (const [x1, y1, x2, y2] of corners) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    return;
  }

  const char = HONOR_CHARS[kind - 27] ?? '?';
  const color = kind === 31 ? C_RED : kind === 32 ? C_GREEN : C_INK;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = "900 186px 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif";
  ctx.strokeText(char, TEX_W / 2, 178);
  ctx.fillText(char, TEX_W / 2, 178);
}

export function getTileFaceTexture(
  kind: TileKind,
  anisotropy = 16
): THREE.CanvasTexture {
  const existing = faceCache.get(kind);
  if (existing) return existing;

  const [canvas, ctx] = makeCanvas(TEX_W * TEX_SCALE, TEX_H * TEX_SCALE);
  ctx.save();
  ctx.scale(TEX_SCALE, TEX_SCALE);
  drawTileFace(ctx, kind);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  faceCache.set(kind, tex);
  return tex;
}

export function getJadeBackTexture(
  isTingSeal: boolean,
  anisotropy = 16
): THREE.CanvasTexture {
  if (isTingSeal && jadeBackTing) return jadeBackTing;
  if (!isTingSeal && jadeBackNormal) return jadeBackNormal;

  const [canvas, ctx] = makeCanvas(TEX_W * TEX_SCALE, TEX_H * TEX_SCALE);
  ctx.save();
  ctx.scale(TEX_SCALE, TEX_SCALE);
  const grad = ctx.createLinearGradient(0, 0, TEX_W, TEX_H);
  grad.addColorStop(0, '#189c6d');
  grad.addColorStop(0.5, '#0f7853');
  grad.addColorStop(1, '#095239');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  ctx.strokeStyle = isTingSeal
    ? 'rgba(255, 224, 130, 0.72)'
    : 'rgba(167, 243, 208, 0.35)';
  ctx.lineWidth = 6;
  drawRoundedRectPath(ctx, 22, 24, TEX_W - 44, TEX_H - 48, 16);
  ctx.stroke();

  if (isTingSeal) {
    // 报听扣牌金色“听”印章
    ctx.fillStyle = 'rgba(120, 40, 10, 0.35)';
    ctx.beginPath();
    ctx.arc(TEX_W / 2, TEX_H / 2, 66, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffd978';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(TEX_W / 2, TEX_H / 2, 62, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffe9a3';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "900 84px 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif";
    ctx.fillText('听', TEX_W / 2, TEX_H / 2 + 4);
  } else {
    // 淡淡玉雕菱纹
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(TEX_W / 2, 95);
    ctx.lineTo(TEX_W - 70, TEX_H / 2);
    ctx.lineTo(TEX_W / 2, TEX_H - 95);
    ctx.lineTo(70, TEX_H / 2);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;

  if (isTingSeal) jadeBackTing = tex;
  else jadeBackNormal = tex;

  return tex;
}

export function getTingBadgeTexture(): THREE.CanvasTexture {
  if (tingBadgeTex) return tingBadgeTex;

  const [canvas, ctx] = makeCanvas(96, 96);
  const grad = ctx.createLinearGradient(0, 0, 0, 96);
  grad.addColorStop(0, '#fde047');
  grad.addColorStop(1, '#d97706');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(48, 48, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(48, 48, 40, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#451a03';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = "900 50px 'PingFang SC', sans-serif";
  ctx.fillText('听', 48, 51);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tingBadgeTex = tex;
  return tex;
}

export interface CompassDrawState {
  circleNumber: number;
  targetCircles: 1 | 2 | 4 | null;
  roundNumber: number;
  circleRotationProgress: number;
  wallCount: number;
  wallTailDrawnCount: number;
  winds: [Wind, Wind, Wind, Wind];
  activeSeat: SeatIndex | null;
}

export function drawCompassCanvas(
  canvas: HTMLCanvasElement,
  data: CompassDrawState
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const S = 512;
  const scaleFactor = canvas.width / S;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(scaleFactor, scaleFactor);

  // 底座暗翡翠盘面
  const bgGrad = ctx.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, S * 0.52);
  bgGrad.addColorStop(0, '#0f513d');
  bgGrad.addColorStop(1, '#06261d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, S, S);

  // 外圈金边线
  ctx.strokeStyle = 'rgba(240, 200, 108, 0.85)';
  ctx.lineWidth = 10;
  drawRoundedRectPath(ctx, 12, 12, S - 24, S - 24, 34);
  ctx.stroke();

  // 中央小方盘
  ctx.fillStyle = 'rgba(3, 24, 18, 0.94)';
  drawRoundedRectPath(ctx, 88, 88, S - 176, S - 176, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(240, 200, 108, 0.62)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // 四个方向风位（0=下，1=右，2=上，3=左）
  const positions: Array<{ seat: SeatIndex; x: number; y: number }> = [
    { seat: 2, x: S / 2, y: 44 },
    { seat: 0, x: S / 2, y: S - 44 },
    { seat: 3, x: 44, y: S / 2 },
    { seat: 1, x: S - 44, y: S / 2 },
  ];

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const pos of positions) {
    const isActive = data.activeSeat === pos.seat;
    const label = WIND_LABELS[data.winds[pos.seat]!];
    ctx.save();
    ctx.translate(pos.x, pos.y);
    if (isActive) {
      ctx.fillStyle = '#fbbf24';
      ctx.shadowColor = 'rgba(251, 191, 36, 0.95)';
      ctx.shadowBlur = 18;
      drawRoundedRectPath(ctx, -47, -30, 94, 60, 14);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#451a03';
    } else {
      ctx.fillStyle = 'rgba(4, 28, 21, 0.82)';
      drawRoundedRectPath(ctx, -42, -28, 84, 56, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.32)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
    }
    ctx.font = "900 54px 'PingFang SC', sans-serif";
    ctx.fillText(label, 0, 2);
    ctx.restore();
  }

  // 中央信息文字（超大号高对比度 3 行）
  const reserved = getReservedWallCount(data.wallTailDrawnCount);
  const playable = Math.max(0, data.wallCount - reserved);

  ctx.fillStyle = '#fde68a';
  ctx.font = "800 38px 'PingFang SC', sans-serif";
  ctx.fillText(
    `第${data.circleNumber}圈${data.targetCircles ? `/${data.targetCircles}` : ''} · ${data.roundNumber}局`,
    S / 2,
    154
  );

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = playable <= 10 ? '#fda4af' : '#fde047';
  ctx.font = "900 76px 'PingFang SC', sans-serif";
  ctx.fillText(`余 ${playable} 张`, S / 2, 256);
  ctx.restore();

  ctx.fillStyle = '#6ee7b7';
  ctx.font = "800 34px 'PingFang SC', sans-serif";
  ctx.fillText(`庄 ${data.circleRotationProgress}/4 · 留${reserved}`, S / 2, 352);

  ctx.restore();
}
