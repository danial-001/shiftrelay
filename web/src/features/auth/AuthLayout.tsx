import type { ReactNode } from 'react';
import { Conveyor, LogoMark } from '../../ui/Logo';

/** Sign-in and sign-up: the problem on the left, the form on the right. No landing page. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <section className="auth-hero" aria-label="Why ShiftRelay">
        <img className="auth-photo" src="/photos/assembly-line.jpg" alt="" width={1800} height={1200} />
        <div className="auth-tint" aria-hidden="true" />
        <div className="auth-scrim" aria-hidden="true" />
        <div className="logo">
          <LogoMark />
          <b>ShiftRelay</b>
        </div>
        <div className="eyebrow">
          <i />
          Shift handover for car assembly lines
        </div>
        <h1>
          At 06:00 the night lead goes home.
          <br />
          What they knew about <em>Station C-14</em> goes with them.
        </h1>
        <p className="lede">
          ShiftRelay turns the shift handover into a list the next lead reads back and signs. Once signed it is sealed, so
          nobody can quietly change it later.
        </p>
        <div className="steps">
          <div className="step">
            <b>01</b>
            <span>Hand over</span>
            <small>Every Stop and Warn station, with what is still open.</small>
          </div>
          <div className="step">
            <b>02</b>
            <span>Read back</span>
            <small>The next lead says each one back in their own words.</small>
          </div>
          <div className="step">
            <b>03</b>
            <span>Seal</span>
            <small>Signed and locked in Postgres. Fixes are added, never edited.</small>
          </div>
        </div>
        <div className="auth-belt">
          <Conveyor cars={3} seconds={10} />
        </div>
        <p className="credit">
          Photo: <a href="https://unsplash.com/@lennykuhne">Lenny Kuhne</a> on{' '}
          <a href="https://unsplash.com/photos/gray-vehicle-being-fixed-inside-factory-using-robot-machines-jHZ70nRk7Ns">Unsplash</a>
        </p>
      </section>
      <section className="auth-side">{children}</section>
    </div>
  );
}
