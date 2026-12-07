export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--brand-500)" />
          <stop offset="0.6" stopColor="var(--brand-700)" />
          <stop offset="1" stopColor="var(--brand-900)" />
        </linearGradient>
      </defs>
      <rect width="30" height="30" rx="8" fill="url(#logo-g)" />
      <path d="M7 15h11M14 9l6 6-6 6M23 8v14" stroke="var(--on-brand)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A small car on the conveyor (generic outline, not any real model). */
export function MiniCar({ delay = 0 }: { delay?: number }) {
  return (
    <svg className="mini-car" style={{ animationDelay: `${delay}s` }} viewBox="0 0 64 22" aria-hidden="true">
      <path className="body" d="M2 18 L3 12 Q4 9 9 9 L18 8 Q24 2 32 2 L42 2 Q48 3 52 8 L60 10 Q63 11 63 15 L63 18 Z" />
      <circle className="wheel" cx="16" cy="18" r="4" />
      <circle className="wheel" cx="50" cy="18" r="4" />
    </svg>
  );
}

export function Conveyor({ cars = 6, seconds = 16 }: { cars?: number; seconds?: number }) {
  return (
    <div className="conveyor" aria-hidden="true">
      <div className="belt" />
      {Array.from({ length: cars }, (_, i) => (
        <MiniCar key={i} delay={-(seconds / cars) * i} />
      ))}
    </div>
  );
}
