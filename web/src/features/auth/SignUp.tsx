import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, post } from '../../lib/api';
import type { Me } from '../../lib/types';
import { AuthLayout } from './AuthLayout';

export function SignUp() {
  const [form, setForm] = useState({ name: '', email: '', password: '', line: '', plant: '', example: true });
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const me = await post<Me>('auth/signup', form);
      qc.setQueryData(['me'], me);
      navigate('/line');
    } catch (err) {
      setError(err instanceof ApiError ? { message: err.message, field: err.field } : { message: 'Something went wrong.' });
      setBusy(false);
    }
  };
  const invalid = (f: string) => (error?.field === f ? true : undefined);

  return (
    <AuthLayout>
      <form className="auth-form" onSubmit={submit} noValidate style={{ gap: 14 }}>
        <div>
          <h2>Create your line</h2>
          <p className="sub">You'll be the plant manager. Invite your shift leads after.</p>
        </div>
        {error && <div className="form-alert" role="alert">{error.message}</div>}
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" className="input" autoComplete="name" value={form.name} onChange={set('name')} aria-invalid={invalid('name')} required />
        </div>
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input id="email" className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} aria-invalid={invalid('email')} required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')}
            aria-invalid={invalid('password')} aria-describedby="pw-hint" required />
          <span id="pw-hint" className="hint">At least 10 characters.</span>
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={form.example} onChange={set('example')} />
          <span>Start with the Northgate example: Line 3, 24 stations and a week of sealed handovers (all made up)</span>
        </label>
        {!form.example && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field">
              <label htmlFor="line">Line name</label>
              <input id="line" className="input" value={form.line} onChange={set('line')} aria-invalid={invalid('line')} placeholder="Final assembly · Line 1" />
            </div>
            <div className="field">
              <label htmlFor="plant">Plant</label>
              <input id="plant" className="input" value={form.plant} onChange={set('plant')} aria-invalid={invalid('plant')} placeholder="Company · Plant 1" />
            </div>
          </div>
        )}
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? (form.example ? 'Setting up Line 3…' : 'Creating…') : form.example ? 'Open the example plant' : 'Create line'}
        </button>
        <p className="form-note">
          Already have an account? <Link to="/">Sign in</Link>. The example plant and its people are made up.
        </p>
      </form>
    </AuthLayout>
  );
}
