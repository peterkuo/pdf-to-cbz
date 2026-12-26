// Original geometric icon for pdf-to-cbz: stacked comic/PDF pages with corner fold & spine.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inRoundRect(x, y, rx, ry, rw, rh, rad) {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
  const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad));
  const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad));
  return (x - cx) ** 2 + (y - cy) ** 2 <= rad ** 2;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      // Warm deep forest backdrop
      let color = 0x345747;

      // Back stacked sheet (offset slightly right-up)
      if (inRoundRect(u, v, 0.30, 0.16, 0.48, 0.62, 0.045)) {
        color = 0x8ea396;
      }

      // Front comic/PDF page
      const onFront = inRoundRect(u, v, 0.22, 0.22, 0.48, 0.62, 0.045);
      if (onFront) {
        // Cut top-right fold triangle
        const inFoldCut = u > 0.54 && v < 0.38 && (u - 0.54) > (0.38 - v);
        if (!inFoldCut) {
          color = 0xf5f3ec;
          // Fold crease flap
          if (u > 0.54 && v < 0.38 && Math.abs((u - 0.54) - (0.38 - v)) < 0.095) {
            color = 0xd9d7ca;
          }
          // Binding spine line on left edge
          if (u >= 0.265 && u <= 0.29 && v >= 0.27 && v <= 0.79) {
            color = 0x345747;
          }
          // Minimal comic panel frames inside page
          if (inRoundRect(u, v, 0.33, 0.34, 0.31, 0.18, 0.015)) {
            color = 0x4b6e5d;
          }
          if (inRoundRect(u, v, 0.33, 0.56, 0.145, 0.20, 0.015)) {
            color = 0xd6d3c5;
          }
          if (inRoundRect(u, v, 0.495, 0.56, 0.145, 0.20, 0.015)) {
            color = 0x8ea396;
          }
        }
      }

      // Clean down-pack arrow notch inside top panel
      const ax = u - 0.485;
      const ay = v - 0.43;
      if (onFront && Math.abs(ax) < 0.012 && ay >= -0.048 && ay <= 0.032) color = 0xf5f3ec;
      if (onFront && ay >= 0.004 && ay <= 0.048 && Math.abs(ax) <= (0.052 - ay) * 1.15 && Math.abs(ax) >= (0.030 - ay) * 1.15) color = 0xf5f3ec;

      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated icons/app-180.png, app-192.png, app-512.png');
