import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMe } from '../../app/hooks';
import { post } from '../../lib/api';
import type { Me } from '../../lib/types';
import { AuthLayout } from '../auth/AuthLayout';

export function Join() {
  const { token } = useParams();
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  return (
    <AuthLayout>
      <div className="auth-form">
        <div>
          <h2>Join a line</h2>
          <p className="muted">You've been invited to a line on ShiftRelay.</p>
        </div>
        {error && <div className="form-alert" role="alert">{error}</div>}
        {me.data ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={async () => {
            try {
              const next = await post<Me>(`join/${token}`);
              qc.setQueryData(['me'], next);
              navigate('/line');
            } catch (e) { setError((e as Error).message); }
          }}>Join as {me.data.user.name}</button>
        ) : (
          <p className="muted">Sign in or <Link to="/signup">create an account</Link> first, then open this link again.</p>
        )}
      </div>
    </AuthLayout>
  );
}
