import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { ease, pop, prog } from './motion';
import { c, DISPLAY, MONO, UI } from './theme';

/** Dark asphalt stage with a slow plum glow and a faint grid, for scenes without screenshots. */
export function Stage({ children, glow = 'signal' }: { children?: ReactNode; glow?: 'signal' | 'stop' }) {
  const f = useCurrentFrame();
  const drift = Math.sin(f / 90) * 40;
  const glowColor = glow === 'signal' ? c('brand-500') : c('stop-500');
  return (
    <AbsoluteFill style={{ background: c('bg-0'), overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute', inset: 0, opacity: 0.5,
          backgroundImage: `linear-gradient(${c('line-1')}55 1px, transparent 1px), linear-gradient(90deg, ${c('line-1')}55 1px, transparent 1px)`,
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(ellipse at 50% 45%, black 20%, transparent 75%)',
        }}
      />
      <div style={{ position: 'absolute', width: 900, height: 900, borderRadius: '50%', left: 360 + drift, top: -260, background: glowColor, opacity: 0.16, filter: 'blur(160px)' }} />
      <div style={{ position: 'absolute', width: 700, height: 700, borderRadius: '50%', right: -120 - drift, bottom: -300, background: c('brand-700'), opacity: 0.22, filter: 'blur(150px)' }} />
      {children}
    </AbsoluteFill>
  );
}

/** Words rise and un-blur one after another. */
export function Words({ text, start, style, stagger = 4, color }: { text: string; start: number; style?: CSSProperties; stagger?: number; color?: string }) {
  const f = useCurrentFrame();
  return (
    <span style={style}>
      {text.split(' ').map((w, i) => {
        const p = prog(f, start + i * stagger, 22);
        return (
          <span
            key={i}
            style={{
              display: 'inline-block', marginRight: '0.26em', opacity: p, color,
              transform: `translateY(${(1 - p) * 18}px)`, filter: `blur(${(1 - p) * 8}px)`,
            }}
          >
            {w}
          </span>
        );
      })}
    </span>
  );
}

/** Lower-third caption: a mono chapter label and one plain sentence. */
export function Caption({ label, text, start, end, top = false }: { label: string; text: string; start: number; end: number; top?: boolean }) {
  const f = useCurrentFrame();
  if (f < start - 2 || f > end + 20) return null;
  const out = 1 - prog(f, end, 16);
  const lab = prog(f, start, 18);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: out }}>
      <div
        style={{
          position: 'absolute', left: 0, right: 0, [top ? 'top' : 'bottom']: 0, height: 300,
          background: `linear-gradient(${top ? '180deg' : '0deg'}, ${c('bg-0')}F7 0%, ${c('bg-0')}D0 50%, transparent 100%)`,
        }}
      />
      <div style={{ position: 'absolute', left: 96, [top ? 'top' : 'bottom']: 74, maxWidth: 1700 }}>
        <div style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 24, letterSpacing: '0.2em', color: c('signal-300'), opacity: lab, transform: `translateX(${(1 - lab) * -12}px)`, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ width: 40 * lab, height: 2, background: c('signal-500'), display: 'inline-block' }} />
          {label}
        </div>
        <Words text={text} start={start + 6} stagger={3} style={{ fontFamily: DISPLAY, fontSize: 64, fontWeight: 600, letterSpacing: '0.005em', color: c('text-1'), lineHeight: 1.08 }} />
      </div>
    </AbsoluteFill>
  );
}

/** A mouse pointer that glides between points and pulses on click. */
export function Cursor({ path, clicks = [] }: { path: { at: number; x: number; y: number }[]; clicks?: number[] }) {
  const f = useCurrentFrame();
  let x = path[0]!.x;
  let y = path[0]!.y;
  for (let i = 1; i < path.length; i++) {
    const p = prog(f, path[i]!.at, 40);
    x += (path[i]!.x - x) * p;
    y += (path[i]!.y - y) * p;
  }
  const appear = prog(f, path[0]!.at - 10, 14);
  let press = 0;
  let ring = 0;
  let ringOn = false;
  for (const at of clicks) {
    if (f >= at && f < at + 8) press = Math.sin(((f - at) / 8) * Math.PI);
    if (f >= at && f < at + 36) {
      ring = (f - at) / 36;
      ringOn = true;
    }
  }
  return (
    <div style={{ position: 'absolute', left: x, top: y, opacity: appear, pointerEvents: 'none' }}>
      {ringOn && (
        <div style={{ position: 'absolute', left: -44 * ring - 6, top: -44 * ring - 6, width: 88 * ring + 12, height: 88 * ring + 12, borderRadius: '50%', border: `3px solid ${c('signal-500')}`, opacity: 1 - ring }} />
      )}
      <svg width="34" height="34" viewBox="0 0 24 24" style={{ transform: `scale(${1 - press * 0.16})`, transformOrigin: '4px 3px', filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.55))' }}>
        <path d="M4 3l14 7.5-6.2 1.6L9 18.5z" fill={c('text-1')} stroke={c('bg-0')} strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** A keyboard key that presses down. */
export function Keycap({ label, pressAt }: { label: string; pressAt: number[] }) {
  const f = useCurrentFrame();
  let d = 0;
  for (const at of pressAt) if (f >= at && f < at + 10) d = Math.sin(((f - at) / 10) * Math.PI);
  return (
    <div
      style={{
        width: 96, height: 96, borderRadius: 18, background: c('bg-3'), border: `2px solid ${c('line-mid')}`,
        boxShadow: `0 ${10 - d * 8}px 0 ${c('bg-band')}, 0 ${18 - d * 10}px 40px rgba(0,0,0,.5)`, transform: `translateY(${d * 8}px)`,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 44, fontWeight: 600,
        color: d > 0.2 ? c('signal-500') : c('text-1'),
      }}
    >
      {label}
    </div>
  );
}

/** A pulsing outline around a region, in screenshot coordinates. */
export function Highlight({ box, start, color = c('signal-500'), radius = 10, padding = 8 }: { box: { x: number; y: number; w: number; h: number }; start: number; color?: string; radius?: number; padding?: number }) {
  const f = useCurrentFrame();
  const p = pop(f, start, 14, 200);
  if (f < start) return null;
  const pulse = 0.5 + 0.5 * Math.sin((f - start) / 9);
  return (
    <div
      style={{
        position: 'absolute', left: box.x - padding, top: box.y - padding, width: box.w + padding * 2, height: box.h + padding * 2,
        borderRadius: radius, border: `2px solid ${color}`, opacity: p, transform: `scale(${1.08 - 0.08 * p})`,
        boxShadow: `0 0 ${10 + pulse * 18}px ${color}88, inset 0 0 ${6 + pulse * 10}px ${color}33`,
      }}
    />
  );
}

export const fadeIn = (f: number, start: number, dur = 16) => interpolate(f, [start, start + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
