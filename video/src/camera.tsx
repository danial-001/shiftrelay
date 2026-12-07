import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { inOut, prog } from './motion';
import { H, W } from './theme';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Key {
  at: number;
  /** Target region in screenshot (CSS px, 1920×1080) coordinates. null = whole screen. */
  box: Box | null;
  /** Breathing room around the box: 1.0 = tight. */
  pad?: number;
  dur?: number;
}
interface Cam {
  s: number;
  cx: number;
  cy: number;
}

function camFor(box: Box | null, pad = 1.35): Cam {
  if (!box) return { s: 1, cx: W / 2, cy: H / 2 };
  const s = Math.max(1, Math.min(3.4, Math.min(W / (box.w * pad), H / (box.h * pad))));
  return { s, cx: box.x + box.w / 2, cy: box.y + box.h / 2 };
}

/** Smooth zoom/pan between keyframes: scale interpolates in log space, the focus point linearly. */
export function useCamera(keys: Key[]) {
  const frame = useCurrentFrame();
  let cam = camFor(keys[0]?.box ?? null, keys[0]?.pad);
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i]!;
    const target = camFor(k.box, k.pad);
    const t = prog(frame, k.at, k.dur ?? 54, inOut);
    if (t <= 0) break;
    cam = {
      s: Math.exp(Math.log(cam.s) + (Math.log(target.s) - Math.log(cam.s)) * t),
      cx: cam.cx + (target.cx - cam.cx) * t,
      cy: cam.cy + (target.cy - cam.cy) * t,
    };
  }
  // Translate so the focus point is centred, then clamp so the screenshot always fills the frame.
  let tx = W / 2 - cam.cx * cam.s;
  let ty = H / 2 - cam.cy * cam.s;
  tx = Math.min(0, Math.max(W - W * cam.s, tx));
  ty = Math.min(0, Math.max(H - H * cam.s, ty));
  const toScreen = (x: number, y: number) => ({ x: x * cam.s + tx, y: y * cam.s + ty });
  return { s: cam.s, tx, ty, toScreen };
}

export function Shot({
  src,
  cam,
  children,
  style,
}: {
  src: string;
  cam: { s: number; tx: number; ty: number };
  children?: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <AbsoluteFill style={{ overflow: 'hidden', ...style }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: W,
          height: H,
          transformOrigin: '0 0',
          transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.s})`,
        }}
      >
        <Img src={staticFile(`shots/${src}`)} style={{ width: W, height: H, display: 'block' }} />
        {children}
      </div>
    </AbsoluteFill>
  );
}
