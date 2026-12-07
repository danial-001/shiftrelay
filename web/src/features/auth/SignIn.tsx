import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, post } from '../../lib/api';
import type { Me } from '../../lib/types';
import { AuthLayout } from './AuthLayout';

export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const me = await post<Me>('auth/login', { email, password });
      qc.setQueryData(['me'], me);
      navigate('/line');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const tryExample = () => navigate('/signup');

  return (
    <AuthLayout>
      <form className="auth-form" onSubmit={submit} noValidate>
        <div>
          <h2>Sign in</h2>
          <p className="sub">For shift leads and plant managers.</p>
        </div>
        {error && <div className="form-alert" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="name@plant.com" />
        </div>
        <div className="field">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <label htmlFor="password" className="field-label">Password</label>
            <button type="button" className="btn-link" onClick={() => setForgot((f) => !f)} aria-expanded={forgot}>
              Forgot?
            </button>
          </div>
          <input id="password" className="input" type="password" autoComplete="current-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} />
          {forgot && <p className="hint">Ask your plant manager to send you a new invite link.</p>}
          <p className="hint">5 wrong tries, then a 15 minute pause.</p>
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="or">or</div>
        <button type="button" className="btn btn-lg demo" onClick={tryExample}>
          Open the example plant <small>7 days · 21 handovers</small>
        </button>
        <p className="form-note">
          Northgate Motors and everyone in it are made up. <Link to="/signup">Create your own line</Link> instead.
        </p>
      </form>
    </AuthLayout>
  );
}
