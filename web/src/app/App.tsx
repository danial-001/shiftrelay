import { Navigate, Route, Routes } from 'react-router';
import { SignIn } from '../features/auth/SignIn';
import { SignUp } from '../features/auth/SignUp';
import { ConsolePage } from '../features/console/Console';
import { Compose } from '../features/handover/Compose';
import { History } from '../features/history/History';
import { InsightsPage } from '../features/insights/Insights';
import { Settings } from '../features/settings/Settings';
import { Join } from '../features/settings/Join';
import { useMe } from './hooks';
import { Shell } from './Shell';

export function App() {
  const me = useMe();
  if (me.isPending) return <div className="empty-state" aria-busy="true" style={{ minHeight: '100dvh' }} />;
  const signedIn = Boolean(me.data);
  return (
    <Routes>
      <Route path="/" element={signedIn ? <Navigate to="/line" replace /> : <SignIn />} />
      <Route path="/signup" element={signedIn ? <Navigate to="/line" replace /> : <SignUp />} />
      <Route path="/join/:token" element={<Join />} />
      <Route element={signedIn ? <Shell me={me.data!} /> : <Navigate to="/" replace />}>
        <Route path="/line" element={<ConsolePage />} />
        <Route path="/handover" element={<Compose />} />
        <Route path="/history" element={<History />} />
        <Route path="/history/:id" element={<ConsolePage readOnly />} />
        <Route path="/insights" element={<InsightsPage />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
