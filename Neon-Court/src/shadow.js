import { CanvasTexture } from 'three';

let texture;
export function softShadowTexture() {
  if (texture) return texture;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d'), gradient = ctx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'rgba(255,255,255,.95)');
  gradient.addColorStop(.42,'rgba(255,255,255,.75)');
  gradient.addColorStop(.75,'rgba(255,255,255,.25)');
  gradient.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle = gradient; ctx.fillRect(0,0,64,64);
  texture = new CanvasTexture(canvas); return texture;
}
