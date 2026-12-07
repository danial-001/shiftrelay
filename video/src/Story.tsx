import { AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame } from 'remotion';
import boxesJson from '../public/shots/boxes.json';
import { Shot, useCamera, type Box } from './camera';
import { inOut, pop, prog, sceneOpacity } from './motion';
import { Caption, Cursor, fadeIn, Highlight, Keycap, Stage, Words } from './parts';
import { c, DISPLAY, MONO, UI } from './theme';

const boxes = boxesJson as unknown as Record<string, Record<string, Box>> & { meta?: { ackTime?: string } };
const B = (shot: string, key: string): Box => (boxes[shot] as Record<string, Box> | undefined)?.[key] ?? { x: 0, y: 0, w: 1920, h: 1080 };
const ACK_TIME = (boxes.meta as { ackTime?: string } | undefined)?.ackTime ?? '06:05';
const X = 14; // crossfade overlap

// Scene lengths at 60 fps
export const SCENES = [
  { id: 'hook', len: 340 },
  { id: 'board', len: 620 },
  { id: 'title', len: 230 },
  { id: 'console', len: 800 },
  { id: 'read', len: 660 },
  { id: 'seal', len: 540 },
  { id: 'correct', len: 360 },
  { id: 'verify', len: 330 },
  { id: 'outro', len: 420 },
] as const;
export const TOTAL = SCENES.reduce((n, s) => n + s.len, 0) - X * (SCENES.length - 1);

export function Story() {
  let from = 0;
  const parts = { hook: Hook, board: Board, title: Title, console: ConsoleScene, read: ReadScene, seal: SealScene, correct: CorrectScene, verify: VerifyScene, outro: Outro };
  return (
    <AbsoluteFill style={{ background: c('bg-0') }}>
      {SCENES.map((s) => {
        const Part = parts[s.id];
        const el = (
          <Sequence key={s.id} from={from} durationInFrames={s.len} name={s.id}>
            <Fade len={s.len}>
              <Part len={s.len} />
            </Fade>
          </Sequence>
        );
        from += s.len - X;
        return el;
      })}
    </AbsoluteFill>
  );
}

function Fade({ len, children }: { len: number; children: React.ReactNode }) {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: sceneOpacity(f, len, X, X) }}>{children}</AbsoluteFill>;
}

const big = { fontFamily: DISPLAY, fontWeight: 600, letterSpacing: '0.005em', lineHeight: 1.04 } as const;

/** The assembly-line photo, tinted plum, drifting slowly. */
function Photo({ len, dim = 0.62 }: { len: number; dim?: number }) {
  const f = useCurrentFrame();
  const z = 1.06 + (f / len) * 0.1;
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: c('bg-1') }}>
      <Img src={staticFile('assembly-line.jpg')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${z}) translateX(${-(f / len) * 30}px)` }} />
      <AbsoluteFill style={{ background: c('brand-700'), mixBlendMode: 'color', opacity: 0.55 }} />
      <AbsoluteFill style={{ background: `linear-gradient(90deg, ${c('bg-1')} 0%, ${c('bg-0')}E6 40%, ${c('brand-900')}99 100%)`, opacity: dim + 0.3 }} />
      <AbsoluteFill style={{ background: `linear-gradient(0deg, ${c('bg-1')} 0%, transparent 45%)` }} />
    </AbsoluteFill>
  );
}

/* ------------------------------------------------------------------ 1. hook */
function Hook({ len }: { len: number }) {
  const f = useCurrentFrame();
  const tick = f >= 64;
  const flip = pop(f, 64, 14, 260);
  const line2 = 150;
  return (
    <AbsoluteFill>
      <Photo len={len} />
      <div style={{ position: 'absolute', left: 140, top: 150, display: 'flex', alignItems: 'center', gap: 22, opacity: fadeIn(f, 0, 20) }}>
        <span style={{ width: 14, height: 14, borderRadius: 7, background: tick ? c('warn-500') : c('run-500'), boxShadow: `0 0 18px ${tick ? c('warn-500') : c('run-500')}` }} />
        <span style={{ ...big, fontSize: 40, letterSpacing: '0.18em', color: c('text-2') }}>LINE 3 · SHIFT CHANGE</span>
      </div>
      <div style={{ position: 'absolute', left: 134, top: 210, ...big, fontWeight: 700, fontSize: 230, color: c('text-1'), fontVariantNumeric: 'tabular-nums', opacity: fadeIn(f, 4, 20) }}>
        <span>{tick ? '06' : '05'}</span>
        <span style={{ opacity: f % 60 < 34 ? 1 : 0.35 }}>:</span>
        <span style={{ display: 'inline-block', transform: `translateY(${tick ? (1 - flip) * -40 : 0}px)`, opacity: tick ? flip : 1 }}>{tick ? '00' : '59'}</span>
      </div>
      <div style={{ position: 'absolute', left: 140, top: 490, width: 1400 }}>
        <Words text="The night lead goes home." start={90} style={{ ...big, fontSize: 92, color: c('text-1') }} />
        <br />
        <Words text="What they knew about C-14 goes with them." start={line2} style={{ ...big, fontSize: 92, color: c('text-1') }} />
      </div>
      <div style={{ position: 'absolute', left: 140, bottom: 60, fontFamily: UI, fontSize: 20, color: c('text-2'), opacity: fadeIn(f, 40) * 0.85 }}>
        Photo: Lenny Kuhne / Unsplash
      </div>
    </AbsoluteFill>
  );
}

/* ------------------------------------------------------------------ 2. the whiteboard problem */
const SHIFTS = [
  { label: 'SAT AFTERNOON', note: 'Written on the board.' },
  { label: 'SAT NIGHT', note: 'Spindle swapped. No change.' },
  { label: 'SUN MORNING', note: 'Copied across.' },
  { label: 'SUN AFTERNOON', note: 'Copied again. Still drifting.' },
];
const TORQUE = [125.4, 124.8, 124.2, 123.5, 123.0, 122.1, 121.0, 120.2, 119.4, 118.6, 117.4, 116.2, 115.1, 114.2];

function Board({ len }: { len: number }) {
  const f = useCurrentFrame();
  const colStart = (i: number) => 30 + i * 70;
  const count = SHIFTS.filter((_, i) => f >= colStart(i) + 24).length;
  const chartP = prog(f, 300, 150, (t) => t);
  // torque sparkline
  const W = 1500;
  const Hc = 220;
  const x = (i: number) => (i / (TORQUE.length - 1)) * W;
  const y = (v: number) => 10 + ((126 - v) / (126 - 113)) * (Hc - 20);
  const shown = Math.max(2, Math.ceil(chartP * TORQUE.length));
  const path = TORQUE.slice(0, shown).map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
  const below = TORQUE.findIndex((v) => v < 118);
  const redPath = shown > below ? TORQUE.slice(below - 1, shown).map((v, i) => `${i ? 'L' : 'M'}${x(below - 1 + i)},${y(v)}`).join(' ') : '';
  return (
    <Stage glow={count >= 4 ? 'stop' : 'signal'}>
      <div style={{ position: 'absolute', left: 140, top: 96, ...big, fontSize: 30, letterSpacing: '0.2em', color: c('text-2'), opacity: fadeIn(f, 0) }}>
        THE SHIFT BOARD · STATION C-14
      </div>
      <div style={{ position: 'absolute', left: 140, right: 140, top: 160, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 22 }}>
        {SHIFTS.map((s, i) => {
          const p = pop(f, colStart(i), 17, 150);
          const stamp = pop(f, colStart(i) + 28, 12, 260);
          const hot = i >= 2;
          return (
            <div
              key={s.label}
              style={{
                opacity: Math.min(1, p * 1.4), transform: `translateY(${(1 - p) * 60}px) rotate(${(i % 2 ? 1 : -1) * 0.8}deg)`,
                background: c('bg-2'), border: `2px solid ${i === 3 ? c('stop-500') : hot ? c('warn-500') : c('line-mid')}`, borderRadius: 16,
                padding: '22px 24px', minHeight: 250, display: 'flex', flexDirection: 'column', gap: 14, position: 'relative',
              }}
            >
              <span style={{ ...big, fontSize: 28, letterSpacing: '0.14em', color: i === 3 ? c('stop-300') : hot ? c('warn-300') : c('text-2') }}>{s.label}</span>
              <span style={{ fontFamily: UI, fontSize: 30, fontWeight: 600, color: c('text-1'), lineHeight: 1.25 }}>“C-14 reads low. Re-calibrate.”</span>
              <span style={{ fontFamily: UI, fontSize: 22, color: c('text-2') }}>{s.note}</span>
              <span style={{ marginTop: 'auto', fontFamily: MONO, fontSize: 17, color: c('text-3') }}>no owner · no time</span>
              <span style={{ position: 'absolute', right: 18, top: 18, ...big, fontSize: 22, letterSpacing: '0.12em', color: c('text-2'), border: `2px solid ${c('line-2')}`, borderRadius: 6, padding: '2px 10px', transform: `scale(${2 - stamp}) rotate(-7deg)`, opacity: stamp }}>
                SIGNED
              </span>
            </div>
          );
        })}
      </div>
      {/* the torque, sinking under the limit */}
      <div style={{ position: 'absolute', left: 140, top: 470, width: W, opacity: fadeIn(f, 290) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: UI, fontSize: 24, color: c('text-2'), marginBottom: 10 }}>
          <span>Wheel nut torque · limit <b style={{ color: c('stop-300') }}>118 Nm</b></span>
          <span>
            Passed on{' '}
            <b style={{ ...big, fontSize: 64, color: count >= 4 ? c('carried-300') : c('text-1'), display: 'inline-block', transform: `scale(${1 + (1 - pop(f, colStart(Math.max(0, count - 1)) + 24, 10, 300)) * 0.3})` }}>{count}×</b>
          </span>
        </div>
        <svg width={W} height={Hc} style={{ display: 'block', overflow: 'visible' }}>
          <rect x={0} y={0} width={W} height={y(118)} fill={c('brand-900')} opacity={0.55} rx={10} />
          <line x1={0} x2={W} y1={y(118)} y2={y(118)} stroke={c('stop-500')} strokeWidth={2} strokeDasharray="10 8" />
          <path d={path} fill="none" stroke={c('signal-500')} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
          {redPath && <path d={redPath} fill="none" stroke={c('stop-500')} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" />}
          {chartP >= 1 && <circle cx={x(TORQUE.length - 1)} cy={y(114.2)} r={10} fill={c('stop-500')} stroke={c('bg-0')} strokeWidth={4} />}
        </svg>
      </div>
      <Caption label="THE PROBLEM" text="Four shifts. Four signatures. Nobody owned it." start={470} end={len - 26} />
    </Stage>
  );
}

/* ------------------------------------------------------------------ 3. title */
function Mark({ size, draw = 1 }: { size: number; draw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30">
      <defs>
        <linearGradient id="vm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c('brand-500')} />
          <stop offset="0.6" stopColor={c('brand-700')} />
          <stop offset="1" stopColor={c('brand-900')} />
        </linearGradient>
      </defs>
      <rect width="30" height="30" rx="8" fill="url(#vm)" />
      <path d="M7 15h11M14 9l6 6-6 6M23 8v14" stroke={c('on-brand')} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="50" strokeDashoffset={50 * (1 - draw)} />
    </svg>
  );
}

function Title() {
  const f = useCurrentFrame();
  const mark = pop(f, 0, 14, 160);
  return (
    <Stage>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 30 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 34, transform: `scale(${0.9 + mark * 0.1})`, opacity: Math.min(1, mark * 1.4) }}>
          <Mark size={150} draw={prog(f, 8, 46)} />
          <span style={{ ...big, fontWeight: 700, fontSize: 170, letterSpacing: '0.04em', textTransform: 'uppercase', color: c('text-1') }}>ShiftRelay</span>
        </div>
        <Words text="Shift handover for car assembly lines." start={40} style={{ ...big, fontSize: 56, fontWeight: 500, color: c('text-2') }} />
      </AbsoluteFill>
    </Stage>
  );
}

/* ------------------------------------------------------------------ 4. the console: the line, Stuck 4× and why */
function Tilt({ start, children }: { start: number; children: React.ReactNode }) {
  const f = useCurrentFrame();
  const p = pop(f, start, 20, 90);
  return (
    <AbsoluteFill style={{ perspective: 2200 }}>
      <AbsoluteFill style={{ transform: `translateY(${(1 - p) * 90}px) rotateX(${(1 - p) * 16}deg) scale(${0.84 + p * 0.16})`, borderRadius: (1 - p) * 24, overflow: 'hidden', boxShadow: `0 60px 140px rgba(0,0,0,${0.7 * (1 - p)})` }}>
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

function AndonPulse({ box, start }: { box: Box; start: number }) {
  const f = useCurrentFrame();
  if (f < start) return null;
  return (
    <>
      {[0, 1].map((i) => {
        const t = ((f - start + i * 30) % 60) / 60;
        return (
          <div
            key={i}
            style={{
              position: 'absolute', left: box.x - t * 14, top: box.y - t * 14, width: box.w + t * 28, height: box.h + t * 28,
              borderRadius: 10, border: `3px solid ${c('stop-500')}`, opacity: (1 - t) * 0.9,
            }}
          />
        );
      })}
    </>
  );
}

function ConsoleScene({ len }: { len: number }) {
  const shot = 'console-0';
  const map = B(shot, 'linemap');
  const cam = useCamera([
    { at: 0, box: null },
    { at: 130, box: { x: map.x, y: map.y, w: map.w, h: map.h + 20 }, pad: 1.04, dur: 64 },
    { at: 300, box: { ...B(shot, 'list'), h: 420 }, pad: 1.06, dur: 64 },
    { at: 460, box: B(shot, 'chart'), pad: 1.1, dur: 64 },
    { at: 620, box: B(shot, 'trail'), pad: 1.12, dur: 64 },
    { at: 760, box: null, dur: 40 },
  ]);
  return (
    <Stage>
      <Tilt start={0}>
        <Shot src={`${shot}.png`} cam={cam}>
          <AndonPulse box={B(shot, 'mapC14')} start={170} />
          <Highlight box={B(shot, 'cardC14')} start={330} color={c('carried-500')} radius={12} padding={4} />
          <Highlight box={B(shot, 'chart')} start={490} color={c('stop-500')} radius={14} padding={4} />
          <Highlight box={B(shot, 'trail')} start={650} color={c('carried-500')} radius={14} padding={4} />
        </Shot>
      </Tilt>
      <Caption label="THE LINE" text="Every station, coloured by its andon light." start={40} end={290} top />
      <Caption label="STUCK 4×" text="Counted from signed handovers. Nobody types it." start={320} end={450} top />
      <Caption label="THE READINGS" text="Torque under the limit for two shifts." start={480} end={610} top />
      <Caption label="THE TRAIL" text="And why: four shifts passed it on." start={640} end={len - 30} top />
    </Stage>
  );
}

/* ------------------------------------------------------------------ 5. read every station, then read back */
function Layered({ shots, at, cam }: { shots: string[]; at: number[]; cam: ReturnType<typeof useCamera> }) {
  const f = useCurrentFrame();
  return (
    <>
      {shots.map((s, i) => (
        <Shot key={s} src={`${s}.png`} cam={cam} style={{ opacity: i === 0 ? 1 : prog(f, at[i]!, 12) }} />
      ))}
    </>
  );
}

function ReadScene({ len }: { len: number }) {
  const f = useCurrentFrame();
  const presses = [36, 76, 116, 156, 196];
  const sign = B('console-ready', 'sign');
  const rb = B('console-ready', 'readback');
  const cam = useCamera([
    { at: 0, box: { x: 0, y: 60, w: 1920, h: 1020 }, pad: 1 },
    { at: 240, box: { x: sign.x - 10, y: sign.y - 10, w: sign.w + 20, h: Math.min(sign.h, 760) }, pad: 1.08, dur: 70 },
  ]);
  const typing = 340;
  return (
    <Stage>
      <Layered shots={['console-0', 'console-read-2', 'console-read-4', 'console-read', 'console-ready']} at={[0, 84, 164, 214, typing - 8]} cam={cam} />
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0', transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.s})` }}>
          {f >= typing - 8 &&
            [0, 1, 2].map((i) => {
              const p = prog(f, typing + i * 36, 36, (t) => t);
              return (
                <div key={i} style={{ position: 'absolute', left: rb.x + 10 + (rb.w - 24) * p, top: rb.y + 9 + i * 21, width: (rb.w - 24) * (1 - p) + 4, height: 21, background: c('bg-1') }}>
                  {p > 0 && p < 1 && <div style={{ position: 'absolute', left: 0, top: 3, width: 2, height: 15, background: c('signal-500') }} />}
                </div>
              );
            })}
          {f >= typing + 140 && <Highlight box={B('console-ready', 'ack')} start={typing + 140} padding={6} radius={12} />}
        </div>
      </AbsoluteFill>
      <div style={{ position: 'absolute', right: 120, bottom: 330, opacity: fadeIn(f, 10) * (1 - prog(f, 226, 14)), display: 'flex', gap: 22, alignItems: 'center' }}>
        <span style={{ ...big, fontSize: 34, letterSpacing: '0.12em', color: c('text-2') }}>MARK READ · NEXT STATION</span>
        <Keycap label="R" pressAt={presses} />
      </div>
      <Caption label="TAKE THE LINE" text="Open every station. One key marks it read." start={20} end={230} />
      <Caption label="READ-BACK" text="For every Stop and Warn, say the plan back in your own words." start={260} end={len - 26} />
    </Stage>
  );
}

/* ------------------------------------------------------------------ 6. acknowledge → sealed plate */
function SealScene({ len }: { len: number }) {
  const f = useCurrentFrame();
  const click = 80;
  const sign = B('console-ready', 'sign');
  const ack = B('console-ready', 'ack');
  const plate = B('console-sealed', 'seal');
  const cam = useCamera([
    { at: 0, box: { x: sign.x - 10, y: sign.y - 10, w: sign.w + 20, h: Math.min(sign.h, 760) }, pad: 1.08 },
    { at: 130, box: { x: plate.x - 20, y: plate.y - 20, w: plate.w + 40, h: plate.h + 40 }, pad: 1.12, dur: 56 },
    { at: 320, box: { x: 760, y: 120, w: 1160, h: 640 }, pad: 1.04, dur: 64 },
  ]);
  const swap = prog(f, click + 6, 12);
  const stamp = pop(f, click + 6, 13, 180);
  const ackScreen = cam.toScreen(ack.x + ack.w / 2, ack.y + ack.h / 2);
  const refusal = pop(f, 330, 16, 140);
  return (
    <Stage>
      <Shot src="console-ready.png" cam={cam} />
      <Shot src="console-sealed.png" cam={cam} style={{ opacity: swap }}>
        <div
          style={{
            position: 'absolute', left: plate.x - 6, top: plate.y - 6, width: plate.w + 12, height: plate.h + 12, borderRadius: 18,
            border: `3px solid ${c('signal-500')}`, opacity: f > click ? (1 - prog(f, click + 20, 40)) : 0,
            transform: `scale(${1.25 - 0.25 * stamp})`,
          }}
        />
      </Shot>
      <div style={{ position: 'absolute', inset: 0, background: c('signal-100'), opacity: (1 - prog(f, click + 4, 24)) * (f >= click + 4 ? 0.18 : 0) }} />
      <Cursor path={[{ at: 18, x: 1500, y: 880 }, { at: 28, x: ackScreen.x - 40, y: ackScreen.y - 6 }]} clicks={[click]} />
      {f >= 330 && (
        <div
          style={{
            position: 'absolute', left: 110, top: 560, width: 780, background: c('bg-1'), border: `2px solid ${c('stop-500')}`, borderRadius: 18,
            padding: '26px 30px', boxShadow: '0 40px 90px rgba(0,0,0,.6)', opacity: refusal, transform: `translateY(${(1 - refusal) * 30}px)`,
          }}
        >
          <div style={{ ...big, fontSize: 24, color: c('stop-300'), letterSpacing: '0.16em', marginBottom: 12 }}>TRYING TO EDIT IT AFTERWARDS</div>
          <div style={{ fontFamily: UI, fontSize: 30, color: c('text-1'), lineHeight: 1.35 }}>
            This handover was acknowledged at {ACK_TIME} and can't be changed. Add a correction instead.
          </div>
          <div style={{ fontFamily: MONO, fontSize: 18, color: c('text-3'), marginTop: 12 }}>Postgres refused the update.</div>
        </div>
      )}
      <Caption label="ACKNOWLEDGE" text="Sign it, and the handover is sealed." start={130} end={310} top />
      <Caption label="SEALED" text="The database itself refuses any change." start={350} end={len - 26} top />
    </Stage>
  );
}

/* ------------------------------------------------------------------ 7. correction */
function CorrectScene({ len }: { len: number }) {
  const shot = 'console-corrected';
  const box = B(shot, 'correction');
  const head = B(shot, 'head');
  const cam = useCamera([
    { at: 0, box: { x: head.x - 10, y: head.y - 10, w: head.w + 20, h: box.y + box.h - head.y + 30 }, pad: 1.06 },
    { at: 190, box: { x: box.x - 20, y: box.y - 120, w: box.w + 40, h: box.h + 160 }, pad: 1.06, dur: 80 },
  ]);
  return (
    <Stage>
      <Shot src={`${shot}.png`} cam={cam}>
        <Highlight box={box} start={50} padding={6} radius={14} color={c('note-500')} />
      </Shot>
      <Caption label="CORRECTIONS" text="A mistake gets a correction underneath. The original stays." start={30} end={len - 26} />
    </Stage>
  );
}

/* ------------------------------------------------------------------ 8. verify chain */
function VerifyScene({ len }: { len: number }) {
  const box = B('history', 'verify');
  const cam = useCamera([
    { at: 0, box: { x: 260, y: 60, w: 1400, h: 760 }, pad: 1 },
    { at: 70, box: { x: box.x, y: box.y - 60, w: box.w, h: box.h + 300 }, pad: 1.05, dur: 70 },
  ]);
  return (
    <Stage>
      <Shot src="history.png" cam={cam}>
        <Highlight box={box} start={90} padding={4} radius={14} color={c('run-500')} />
      </Shot>
      <Caption label="HANDOVERS" text="Each seal links to the one before. One click checks them all." start={30} end={len - 26} />
    </Stage>
  );
}

/* ------------------------------------------------------------------ 9. outro */
function Outro({ len }: { len: number }) {
  const f = useCurrentFrame();
  const chips = ['React + TypeScript', 'Django REST', 'PostgreSQL triggers', 'Hash-chained seals'];
  return (
    <Stage>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 30, opacity: 1 - prog(f, len - 40, 30) }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, opacity: fadeIn(f, 0, 20) }}>
          <Mark size={92} />
          <span style={{ ...big, fontWeight: 700, fontSize: 112, letterSpacing: '0.04em', textTransform: 'uppercase', color: c('text-1') }}>ShiftRelay</span>
        </div>
        <div style={{ textAlign: 'center' }}>
          <Words text="Every open issue handed over." start={14} style={{ ...big, fontSize: 66, color: c('text-1') }} />
          <br />
          <Words text="Read back. Signed. Sealed." start={34} color={c('signal-300')} style={{ ...big, fontSize: 66 }} />
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 12 }}>
          {chips.map((t, i) => {
            const p = pop(f, 80 + i * 8, 16, 200);
            return (
              <span key={t} style={{ fontFamily: UI, fontWeight: 600, fontSize: 22, color: c('text-2'), border: `1.5px solid ${c('line-mid')}`, background: c('bg-2'), borderRadius: 10, padding: '10px 18px', opacity: p, transform: `translateY(${(1 - p) * 14}px)` }}>
                {t}
              </span>
            );
          })}
        </div>
        <div style={{ ...big, fontSize: 24, color: c('text-3'), marginTop: 22, letterSpacing: '0.16em', opacity: fadeIn(f, 130) }}>
          PROJECT 05/50 · NORTHGATE MOTORS IS FICTIONAL · PHOTO: LENNY KUHNE / UNSPLASH
        </div>
      </AbsoluteFill>
    </Stage>
  );
}

/* ------------------------------------------------------------------ cover (still) */
export function Cover() {
  return (
    <AbsoluteFill style={{ background: c('bg-0'), overflow: 'hidden' }}>
      <Img src={staticFile('assembly-line.jpg')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.5 }} />
      <AbsoluteFill style={{ background: c('brand-700'), mixBlendMode: 'color', opacity: 0.6 }} />
      <AbsoluteFill style={{ background: `linear-gradient(90deg, ${c('bg-0')} 30%, ${c('bg-0')}D9 50%, ${c('brand-900')}80 100%)` }} />
      <div style={{ position: 'absolute', right: -170, top: 150, width: 1240, height: 698, transform: 'perspective(2400px) rotateY(-15deg) rotateX(5deg)', borderRadius: 18, overflow: 'hidden', border: `2px solid ${c('line-mid')}`, boxShadow: '0 80px 160px rgba(0,0,0,.75)' }}>
        <Img src={staticFile('shots/console-0.png')} style={{ width: 1240, height: 698 }} />
      </div>
      <div style={{ position: 'absolute', left: 110, top: 0, bottom: 0, width: 900, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <Mark size={58} />
          <span style={{ ...big, fontWeight: 700, fontSize: 52, letterSpacing: '0.06em', textTransform: 'uppercase', color: c('text-1') }}>ShiftRelay</span>
        </div>
        <div style={{ ...big, fontWeight: 700, fontSize: 132, lineHeight: 0.98, color: c('text-1') }}>
          One fault.
          <br />
          Four shifts.
          <br />
          <span style={{ fontSize: 112, color: c('carried-300'), border: `4px solid ${c('carried-500')}`, borderRadius: 16, padding: '2px 26px', display: 'inline-block', marginTop: 18, letterSpacing: '0.04em', background: `repeating-linear-gradient(-45deg, ${c('carried-500')}33 0 14px, ${c('bg-0')}CC 14px 28px)` }}>
            STUCK 4×
          </span>
        </div>
        <div style={{ fontFamily: UI, fontSize: 32, color: c('text-2') }}>Shift handover for car assembly lines, sealed in Postgres.</div>
        <div style={{ ...big, fontSize: 26, color: c('signal-300'), letterSpacing: '0.2em' }}>PROJECT 05/50</div>
      </div>
    </AbsoluteFill>
  );
}
