import { useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, Eye, EyeOff, HeartPulse, ShieldCheck, UserRound } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { validateLoginCredentials } from '../auth/loginValidation.js';
import { dashboardPathForRole, registrationRoleForAccountType } from '../auth/roleRouting.js';
import { authErrorMessage } from '../lib/authErrors.js';
import { Button } from '../components/Button.jsx';
import { Brand } from '../components/Navbar.jsx';

function AuthShell({ eyebrow, title, children, variant = 'auth' }) {
  return <main className={`auth-page ${variant}-page`}><section className="auth-card"><div className="auth-card-head"><Brand /><Link to="/" className="auth-back"><ArrowLeft size={15} /> Back to MediSeek</Link><span className="auth-icon"><HeartPulse size={21} /></span><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>Your Health, Just a Search Away.</p></div>{children}</section><aside className="auth-aside"><div className="auth-aside-content"><Brand light /><div className="eyebrow">A MORE THOUGHTFUL EXPERIENCE</div><h2>Good care begins<br />with feeling <em>informed.</em></h2><p>MediSeek is growing into a clearer way to explore local pharmacy care across Pakistan.</p><div className="auth-aside-note"><Check size={15} /> Simple, considered and centred on you</div></div><span className="auth-aside-decoration" aria-hidden="true"><span /><span /><span /></span></aside></main>;
}

function Field({ label, id, error, ...props }) {
  return <div className="form-field"><label htmlFor={id}>{label}</label><input id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...props} />{error && <small className="field-error" id={`${id}-error`}>{error}</small>}</div>;
}

function PasswordField({ label = 'Password', id = 'password', value, onChange, error, autoComplete = 'current-password', hint }) {
  const [visible, setVisible] = useState(false);
  return <div className="form-field"><label htmlFor={id}>{label}</label><div className="password-input-wrap"><input id={id} type={visible ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} /> <button type="button" className="password-toggle" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>{error && <small className="field-error" id={`${id}-error`}>{error}</small>}{hint && <small className="field-hint">{hint}</small>}</div>;
}

function destinationFor(profile) {
  return dashboardPathForRole(profile?.role);
}

export function LoginPage() {
  const navigate = useNavigate();
  const { login, sendPasswordReset } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault(); setErrors({}); setMessage('');
    const next = validateLoginCredentials(form.email, form.password);
    if (Object.keys(next).length) { setErrors(next); return; }
    setBusy(true);
    try { const result = await login({ email: form.email.trim(), password: form.password }); navigate(destinationFor(result.profile), { replace: true }); }
    catch (error) { setErrors({ form: authErrorMessage(error) }); }
    finally { setBusy(false); }
  };

  const resetPassword = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setErrors({ email: 'Enter your account email above first.' }); return; }
    setBusy(true); setErrors({}); setMessage('');
    try {
      const result = await sendPasswordReset(form.email.trim());
      setMessage(result.message);
    } catch (error) { setErrors({ form: authErrorMessage(error) }); }
    finally { setBusy(false); }
  };

  return <AuthShell eyebrow="WELCOME BACK" title="Log in to MediSeek" variant="auth">
    <form className="auth-form" onSubmit={submit} noValidate>
      <Field label="Email address" id="login-email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} error={errors.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
      <PasswordField value={form.password} error={errors.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
      <div className="auth-form-row"><span /><button type="button" className="inline-link" onClick={resetPassword} disabled={busy}>Forgot password?</button></div>
      {errors.form && <p className="auth-error" role="alert">{errors.form}</p>}{message && <p className="auth-preview-note" role="status">{message}</p>}
      <Button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Log in'} <ArrowRight size={16} /></Button>
    </form>
    <div className="auth-card-footer">New to MediSeek? <Link to="/register">Create an account <ArrowRight size={14} /></Link></div>
    <p className="auth-legal"><ShieldCheck size={14} /> Your MediSeek account and role are secured by the server.</p>
  </AuthShell>;
}

export function RegisterPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [accountType, setAccountType] = useState(() => searchParams.get('type') === 'seller' ? 'SELLER' : 'CUSTOMER');
  const seller = accountType === 'SELLER';
  const navigate = useNavigate();
  const { register } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', pharmacyName: '', city: '', address: '', licenseNumber: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const update = (key) => (event) => { setForm({ ...form, [key]: event.target.value }); setErrors({ ...errors, [key]: '' }); setMessage(''); };
  const chooseAccountType = (nextType) => {
    setAccountType(nextType);
    setSearchParams(nextType === 'SELLER' ? { type: 'seller' } : {}, { replace: true });
    setErrors({}); setMessage('');
  };
  const validateForm = () => {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'Enter your name (at least 2 characters).';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) next.email = 'Enter a valid email address.';
    const categories = [/[a-z]/.test(form.password), /[A-Z]/.test(form.password), /\d/.test(form.password), /[^A-Za-z0-9]/.test(form.password)];
    if (form.password.length < 12 || categories.filter(Boolean).length < 3) next.password = 'Use at least 12 characters and three character types.';
    if (form.confirm !== form.password) next.confirm = 'Your passwords do not match.';
    if (seller && form.pharmacyName.trim().length < 2) next.pharmacyName = 'Enter the pharmacy name.';
    if (seller && form.city.trim().length < 2) next.city = 'Enter the pharmacy city.';
    if (seller && form.address.trim().length < 5) next.address = 'Enter the pharmacy address.';
    return next;
  };
  const submit = async (event) => {
    event.preventDefault(); setMessage('');
    const next = validateForm(); setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const result = await register({
        email: form.email.trim(), password: form.password, confirmPassword: form.confirm,
        displayName: form.name.trim(), role: registrationRoleForAccountType(accountType),
        pharmacy: seller ? { name: form.pharmacyName.trim(), city: form.city.trim(), address: form.address.trim(), licenseNumber: form.licenseNumber.trim() } : undefined,
      });
      navigate(destinationFor(result.profile), { replace: true });
    } catch (error) { setErrors({ form: authErrorMessage(error) }); }
    finally { setBusy(false); }
  };

  return <AuthShell eyebrow={seller ? 'PHARMACY PARTNER' : 'GET STARTED'} title={seller ? 'Register your pharmacy' : 'Create your account'} variant={seller ? 'seller-auth register' : 'register'}>
    <div className="account-choice-label">Choose your account type</div><div className="account-type-switch" role="group" aria-label="Choose account type">
      <button type="button" className={!seller ? 'selected' : ''} aria-pressed={!seller} onClick={() => chooseAccountType('CUSTOMER')}><UserRound size={17} /><span><b>Customer</b><small>Search and request medicines</small></span></button>
      <button type="button" className={seller ? 'selected' : ''} aria-pressed={seller} onClick={() => chooseAccountType('SELLER')}><Building2 size={17} /><span><b>Seller</b><small>Register your pharmacy</small></span></button>
    </div>
    <form className="auth-form" onSubmit={submit} noValidate>
      <Field label={seller ? 'Contact person' : 'Your name'} id="register-name" autoComplete="name" placeholder="Your full name" value={form.name} error={errors.name} onChange={update('name')} />
      <Field label="Email address" id="register-email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} error={errors.email} onChange={update('email')} />
      <PasswordField id="register-password" label="Create password" autoComplete="new-password" hint="At least 12 characters and three character types" value={form.password} error={errors.password} onChange={update('password')} />
      <PasswordField id="register-confirm" label="Confirm password" autoComplete="new-password" value={form.confirm} error={errors.confirm} onChange={update('confirm')} />
      {seller && <div className="seller-profile-fields"><div className="seller-form-divider"><Building2 size={15} /> Pharmacy profile</div><Field label="Pharmacy name" id="pharmacy-name" placeholder="Registered pharmacy name" value={form.pharmacyName} error={errors.pharmacyName} onChange={update('pharmacyName')} /><Field label="City" id="pharmacy-city" autoComplete="address-level2" placeholder="e.g. Lahore" value={form.city} error={errors.city} onChange={update('city')} /><Field label="Pharmacy address" id="pharmacy-address" autoComplete="street-address" placeholder="Street, area and city" value={form.address} error={errors.address} onChange={update('address')} /><Field label="License number (optional)" id="pharmacy-license" placeholder="Can be added for verification" value={form.licenseNumber} onChange={update('licenseNumber')} /></div>}
      {errors.form && <p className="auth-error" role="alert">{errors.form}</p>}{message && <p className="auth-preview-note" role="status">{message}</p>}
      <Button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Creating account…' : seller ? 'Create seller account' : 'Create customer account'} <ArrowRight size={16} /></Button>
      <p className="auth-legal"><ShieldCheck size={14} /> {seller ? 'Your pharmacy will start as pending verification.' : 'Admin access cannot be selected during registration.'}</p>
    </form>
    <div className="auth-card-footer">Already have an account? <Link to="/login">Log in <ArrowRight size={14} /></Link></div>
  </AuthShell>;
}

export function PasswordResetPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { confirmPasswordReset } = useAuth();
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const token = searchParams.get('token') || '';

  const submit = async (event) => {
    event.preventDefault(); setError('');
    if (!token) { setError('This password setup link is missing its token. Request a new link.'); return; }
    if (form.password !== form.confirm) { setError('Your passwords do not match.'); return; }
    setBusy(true);
    try {
      const result = await confirmPasswordReset({ token, password: form.password, confirmPassword: form.confirm });
      navigate(destinationFor(result.profile), { replace: true });
    } catch (failure) { setError(authErrorMessage(failure)); }
    finally { setBusy(false); }
  };

  return <AuthShell eyebrow="ACCOUNT RECOVERY" title="Set a new password">
    <form className="auth-form" onSubmit={submit} noValidate>
      <PasswordField id="reset-password" label="New password" autoComplete="new-password" hint="At least 12 characters and three character types" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
      <PasswordField id="reset-confirm" label="Confirm password" autoComplete="new-password" value={form.confirm} onChange={(event) => setForm({ ...form, confirm: event.target.value })} />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <Button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Saving…' : 'Set password'} <ArrowRight size={16} /></Button>
    </form>
    <div className="auth-card-footer"><Link to="/login">Return to login <ArrowRight size={14} /></Link></div>
  </AuthShell>;
}
