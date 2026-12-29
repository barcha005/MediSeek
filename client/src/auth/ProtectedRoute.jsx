import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowLeft, LockKeyhole, ShieldAlert } from 'lucide-react';
import { useAuth } from './AuthContext.jsx';
import { Button } from '../components/Button.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';

function AccessMessage({ title, message, actions }) {
  return <main className="access-page"><section className="access-card"><span className="access-icon"><LockKeyhole size={21} /></span><div className="eyebrow">ACCOUNT ACCESS</div><h1>{title}</h1><p>{message}</p>{actions}</section></main>;
}

export function ProtectedRoute({ children, roles }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) return <main className="auth-loading-page"><LoadingSpinner label="Checking your sign-in…" /></main>;
  if (!auth.configured) return <AccessMessage title="Sign-in is unavailable" message="MediSeek authentication is temporarily unavailable. Try again later." actions={<Link className="access-back-link" to="/"> <ArrowLeft size={14} /> Return to MediSeek</Link>} />;
  if (!auth.user) return <Navigate to={roles?.includes('ADMIN') ? '/login' : '/login'} state={{ from: location.pathname }} replace />;
  if (auth.profileError || !auth.profile) return <AccessMessage title="Profile setup required" message={auth.profileError || 'Your MediSeek profile is not ready yet.'} actions={<div className="access-action-row"><Button to="/contact" variant="outline">Contact support</Button><Button onClick={auth.logout}>Sign out</Button></div>} />;
  if (roles && !roles.includes(auth.role)) return <AccessMessage title="You don’t have access to this area" message="This account does not have the required server-authorized role. If you believe this is an error, contact MediSeek support." actions={<div className="access-action-row"><Button to="/account" variant="outline">My account</Button><Button onClick={auth.logout}>Sign out</Button></div>} />;
  return children;
}

export function RoleDenied({ requiredRole }) {
  return <AccessMessage title="Access restricted" message={`A ${requiredRole} account is required to open this area.`} actions={<Link to="/" className="access-back-link"><ShieldAlert size={14} /> Return to MediSeek</Link>} />;
}
