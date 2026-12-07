import { Easing, interpolate, spring } from 'remotion';
import { FPS } from './theme';

export const ease = Easing.bezier(0.2, 0.7, 0.2, 1);
export const inOut = Easing.bezier(0.65, 0, 0.35, 1);

/** 0→1 over [start, start+dur] with an ease, clamped. */
export const prog = (frame: number, start: number, dur: number, easing = ease) =>
  interpolate(frame, [start, start + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });

export const pop = (frame: number, start: number, damping = 16, stiffness = 170) =>
  spring({ frame: frame - start, fps: FPS, config: { damping, stiffness, mass: 0.9 } });

export const sec = (s: number) => Math.round(s * FPS);

/** Fade a whole scene in and out. */
export const sceneOpacity = (frame: number, dur: number, fadeIn = 14, fadeOut = 14) =>
  Math.min(prog(frame, 0, fadeIn, Easing.linear), 1 - prog(frame, dur - fadeOut, fadeOut, Easing.linear));
