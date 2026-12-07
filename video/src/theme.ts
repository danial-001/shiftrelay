import tokens from '../../docs/brand/tokens.json';

type Tok = keyof typeof tokens.color;
export const c = (name: Tok): string => tokens.color[name].value;
export const FPS = 60;
export const W = 1920;
export const H = 1080;
export const UI = "'Inter Variable', Inter, system-ui, sans-serif";
export const DISPLAY = "'Barlow Condensed', 'Arial Narrow', sans-serif";
export const MONO = "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace";
