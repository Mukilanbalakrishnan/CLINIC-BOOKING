import { useId, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Mail,
  Settings,
  Stethoscope,
  Ticket,
  UserRoundCog,
  UserRoundPlus,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { defaultRouteForRole } from '../components/dashboard/DashboardSidebar';
import { useAuth } from '../contexts/AuthContext';
import { getApiErrorMessage } from '../lib/api';
import clinicLoginBg from '../assets/auth/clinic-login-bg.webp';
import purpleLeavesBottom from '../assets/auth/purple-leaves.webp';
import purpleLeavesTop from '../assets/auth/purple-leaves-accent.webp';
import '../styles/auth-login.css';
import type { RoleName } from '../types';

interface LoginRoleOption {
  id: 'PATIENT' | 'DOCTOR' | 'RECEPTIONIST' | 'ADMIN';
  label: string;
  acceptedRoles: RoleName[];
  defaultDemoEmail: string;
  icon: React.ReactNode;
}

const LOGIN_ROLES: LoginRoleOption[] = [
  {
    id: 'PATIENT',
    label: 'Patient',
    acceptedRoles: ['PATIENT'],
    defaultDemoEmail: 'patient@dermcare.clinic',
    icon: <UserRoundPlus className="h-4.5 w-4.5" />,
  },
  {
    id: 'DOCTOR',
    label: 'Doctor',
    acceptedRoles: ['DOCTOR'],
    defaultDemoEmail: 'dr.meera@dermcare.clinic',
    icon: <Stethoscope className="h-4.5 w-4.5" />,
  },
  {
    id: 'RECEPTIONIST',
    label: 'Receptionist',
    acceptedRoles: ['RECEPTIONIST'],
    defaultDemoEmail: 'reception@dermcare.clinic',
    icon: <UserRoundCog className="h-4.5 w-4.5" />,
  },
  {
    id: 'ADMIN',
    label: 'Admin',
    acceptedRoles: ['CLINIC_ADMIN', 'SUPER_ADMIN'],
    defaultDemoEmail: 'admin@dermcare.clinic',
    icon: <Settings className="h-4.5 w-4.5" />,
  },
];

const FEATURE_ITEMS = [
  { label: 'Book Appointment', icon: CalendarCheck },
  { label: 'Live Token Tracking', icon: Ticket },
  { label: 'Consultation History', icon: FileText },
  { label: 'Personalized Care', icon: UserRoundPlus },
] as const;

const REMEMBER_EMAIL_KEY = 'dermcare_remember_email';
const DEFAULT_DEMO_PASSWORD = 'Clinic@2026!';

const QUICK_DOCTOR_ACCOUNTS = [
  { label: 'Dr. Meera', email: 'dr.meera@dermcare.clinic' },
  { label: 'Dr. Arjun', email: 'dr.arjun@dermcare.clinic' },
  { label: 'Dr. Kavya', email: 'dr.kavya@dermcare.clinic' },
] as const;

function DermCarePurpleLotusEmblem({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const centerGrad = `lotusCenter-${uid}`;
  const sideGrad = `lotusSide-${uid}`;

  return (
    <svg viewBox="0 0 48 44" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={centerGrad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9A41C7" />
          <stop offset="100%" stopColor="#582387" />
        </linearGradient>
        <linearGradient id={sideGrad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C4A6E8" />
          <stop offset="100%" stopColor="#7C3CA8" />
        </linearGradient>
      </defs>
      {/* Center tall petal */}
      <path
        d="M24 3 C18 13, 18 27, 24 37 C30 27, 30 13, 24 3 Z"
        fill={`url(#${centerGrad})`}
      />
      {/* Left tilted petal */}
      <path
        d="M22 36 C12 31, 6 21, 7 11 C15 14, 20 23, 22 36 Z"
        fill={`url(#${sideGrad})`}
      />
      {/* Right tilted petal */}
      <path
        d="M26 36 C36 31, 42 21, 41 11 C33 14, 28 23, 26 36 Z"
        fill={`url(#${sideGrad})`}
      />
      {/* Subtle lower accent flare */}
      <path
        d="M11 35 C18 39, 30 39, 37 35"
        stroke="#8E35B5"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  );
}

function GoogleMulticolorIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 5.04c1.9 0 3.51.73 4.62 1.79l3.38-3.38C17.95 1.54 15.2.5 12 .5 7.31.5 3.26 3.19 1.29 7.12l3.94 3.06C6.17 7.36 8.85 5.04 12 5.04Z"
      />
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.82-.07-1.64-.22-2.43H12v4.62h6.46c-.28 1.5-1.13 2.77-2.4 3.63l3.78 2.93c2.21-2.04 3.66-5.05 3.66-8.75Z"
      />
      <path
        fill="#FBBC05"
        d="M5.23 14.82A6.97 6.97 0 0 1 4.86 12c0-.98.17-1.93.37-2.82L1.29 6.12A11.46 11.46 0 0 0 .5 12c0 1.94.47 3.77 1.29 5.38l3.44-2.56Z"
      />
      <path
        fill="#34A853"
        d="M12 23.5c3.24 0 5.96-1.07 7.95-2.9l-3.78-2.93c-1.07.72-2.44 1.15-4.17 1.15-3.15 0-5.83-2.32-6.77-5.44l-3.94 3.06C3.26 20.81 7.31 23.5 12 23.5Z"
      />
    </svg>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [selectedRole, setSelectedRole] = useState<LoginRoleOption['id']>('PATIENT');
  const [identifier, setIdentifier] = useState(
    () => localStorage.getItem(REMEMBER_EMAIL_KEY) || LOGIN_ROLES[0].defaultDemoEmail
  );
  const [password, setPassword] = useState(DEFAULT_DEMO_PASSWORD);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() =>
    Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY))
  );
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const handleSelectRole = (opt: LoginRoleOption) => {
    setSelectedRole(opt.id);
    setIdentifier(opt.defaultDemoEmail);
    setPassword(DEFAULT_DEMO_PASSWORD);
    setAuthError(null);
    setInfoNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setAuthError(null);
    setInfoNotice(null);

    const trimmed = identifier.trim();
    if (!trimmed) {
      setAuthError('Please enter your registered email address.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setAuthError(
        'Mobile number login is not enabled on this server yet. Please sign in with your registered email address.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const verifiedUser = await login(trimmed, password);
      if (rememberMe) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, trimmed);
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY);
      }

      // Redirect strictly according to backend-verified user role
      navigate(defaultRouteForRole(verifiedUser.role));
    } catch (err) {
      setAuthError(
        getApiErrorMessage(err, 'Invalid credentials or inactive account. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = () => {
    setAuthError(null);
    setInfoNotice(
      'For security, password resets are handled through Clinic Administration or Front-Desk verification.'
    );
  };

  const handleGoogleClick = () => {
    setAuthError(null);
    setInfoNotice(
      'Google OAuth is not configured on this server. Please sign in using your registered patient email and password.'
    );
  };

  const activeRoleObj = LOGIN_ROLES.find((r) => r.id === selectedRole) || LOGIN_ROLES[0];

  return (
    <div className="auth-login-page">
      {/* Hidden 0-size SVG defining exact organic flowing right & bottom curve mask */}
      <svg width="0" height="0" aria-hidden="true" className="absolute pointer-events-none">
        <defs>
          <clipPath id="auth-clinic-organic-clip" clipPathUnits="objectBoundingBox">
            <path d="M 0 0 L 0.94 0 C 0.87 0.16, 0.88 0.34, 0.89 0.52 C 0.90 0.72, 0.84 0.88, 0.66 0.94 C 0.44 1.00, 0.18 0.95, 0 0.87 Z" />
          </clipPath>
        </defs>
      </svg>

      {/* Layer 2 & 3: Clinic Interior Photography + Localized Left Ivory Wash */}
      <div className="auth-stage-backdrop" aria-hidden="true">
        <div className="auth-photo-masked-wrap">
          <img
            src={clinicLoginBg}
            alt=""
            className="auth-clinic-photo"
          />
          <div className="auth-photo-readability-wash" />
        </div>
      </div>

      {/* Layer 4 & 5: Signature Flowing Silk & Lavender Architectural Curves */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        className="auth-organic-ribbons"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ribbonSoft" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F5EEFD" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#E1CEF6" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#CDB5ED" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="ribbonMid" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#C8AEEB" stopOpacity="0.58" />
            <stop offset="50%" stopColor="#E7D9F8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#FCFAFF" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id="ribbonRim" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
            <stop offset="50%" stopColor="#D6B9F3" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.8" />
          </linearGradient>
        </defs>

        {/* Bottom-left translucent lavender silk ribbon sweeping into right wing */}
        <path
          d="M 0 775 C 210 855, 450 885, 665 815 C 835 760, 825 495, 810 270 C 795 100, 830 25, 875 0 L 1440 0 L 1440 900 L 0 900 Z"
          fill="url(#ribbonSoft)"
        />
        {/* Floating secondary glass-ribbon layer for 3D depth */}
        <path
          d="M 110 845 C 340 895, 575 885, 735 795 C 845 732, 845 505, 828 280 C 815 110, 855 30, 910 0 L 980 0 C 905 70, 875 210, 895 430 C 915 675, 870 810, 680 900 L 110 900 Z"
          fill="url(#ribbonMid)"
        />
        {/* Illuminated edge highlight tracing the main S-curve */}
        <path
          d="M 0 778 C 205 858, 448 886, 665 816 C 835 760, 825 495, 810 270 C 795 100, 830 25, 875 0"
          fill="none"
          stroke="url(#ribbonRim)"
          strokeWidth="2.6"
        />
      </svg>

      {/* Layer 8: Translucent Purple Botanical Leaf Cutouts */}
      <img
        src={purpleLeavesBottom}
        alt=""
        loading="lazy"
        decoding="async"
        className="auth-leaf-deco auth-leaf-deco--bottom-left"
        aria-hidden="true"
      />
      <img
        src={purpleLeavesTop}
        alt=""
        loading="lazy"
        decoding="async"
        className="auth-leaf-deco auth-leaf-deco--top-right"
        aria-hidden="true"
      />

      {/* LEFT 55%: Brand Identity, Editorial Heading & Glass Feature Panel */}
      <div className="auth-left-wing">
        <div className="space-y-2">
          <div className="auth-brand-block">
            <Link to="/" className="auth-brand-link" aria-label="Return to DermCare Clinical homepage">
              <DermCarePurpleLotusEmblem className="h-10 w-10 shrink-0" />
              <div className="flex flex-col">
                <span className="auth-brand-text-primary">DermCare</span>
                <span className="auth-brand-text-secondary">Clinical</span>
              </div>
            </Link>
            <div className="auth-tagline-pill">Skin · Hair · Aesthetic · Wellness</div>
          </div>

          <div className="auth-hero-copy">
            <h1 className="auth-hero-heading">
              Advanced
              <br />
              Dermatology Care
              <br />
              for Healthier Skin
            </h1>
            <p className="auth-hero-subline">
              Book appointments, track your tokens, and manage your care — all in one place.
            </p>
          </div>
        </div>

        {/* Bottom Glassmorphic 4-Feature Bar */}
        <div className="auth-feature-panel" aria-label="Platform highlights">
          {FEATURE_ITEMS.map(({ label, icon: Icon }) => (
            <div key={label} className="auth-feature-item">
              <Icon className="auth-feature-icon" strokeWidth={1.75} aria-hidden="true" />
              <span className="auth-feature-label">{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT 45%: Floating Ivory-Lavender Authentication Card */}
      <main className="auth-right-wing">
        <div className="auth-login-card">
          {/* Card Header */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="inline-flex items-center gap-2.5 mb-3">
              <DermCarePurpleLotusEmblem className="h-9 w-9 shrink-0" />
              <div className="text-left leading-tight">
                <div className="font-display text-lg font-bold text-[#382052] leading-none">
                  DermCare
                </div>
                <div className="text-xs font-semibold text-[#51475E]">Clinical</div>
              </div>
            </div>
            <h2 className="text-xl sm:text-[23px] font-bold text-[#2D2041] tracking-tight">
              Welcome Back
            </h2>
            <p className="text-xs text-[#80738E] mt-1">Sign in to your account</p>
          </div>

          {/* 4-Role Selector (RadioGroup) */}
          <div
            role="radiogroup"
            aria-label="Select clinic portal role"
            className={`auth-role-selector ${selectedRole === 'DOCTOR' ? 'mb-2.5' : 'mb-5'}`}
          >
            {LOGIN_ROLES.map((opt) => {
              const active = selectedRole === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectRole(opt)}
                  className={`auth-role-tile ${active ? 'auth-role-active' : ''}`}
                >
                  <span className={active ? 'text-white' : 'text-[#602A91]'}>{opt.icon}</span>
                  <span className="truncate max-w-full">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {selectedRole === 'DOCTOR' && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 mb-4">
              {QUICK_DOCTOR_ACCOUNTS.map((doc) => {
                const isSelected = identifier.trim().toLowerCase() === doc.email;
                return (
                  <button
                    key={doc.email}
                    type="button"
                    onClick={() => {
                      setIdentifier(doc.email);
                      setPassword(DEFAULT_DEMO_PASSWORD);
                      setAuthError(null);
                      setInfoNotice(null);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all border ${
                      isSelected
                        ? 'bg-[#EDE4F7] border-[#8E35B5] text-[#382052]'
                        : 'bg-white border-[#E5DDED] text-[#665C75] hover:border-[#B79ADD] hover:text-[#382052]'
                    }`}
                  >
                    {doc.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Accessible Error & Info Banners */}
          {authError && (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded-2xl text-xs font-medium text-[#99293B] bg-[#FCE8EC] border border-[#F0B4BE]"
            >
              {authError}
            </div>
          )}
          {infoNotice && (
            <div
              role="status"
              className="mb-4 px-3.5 py-2.5 rounded-2xl text-xs font-medium text-[#382052] bg-[#EDE4F7] border border-[#B79ADD]"
            >
              {infoNotice}
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="auth-input-wrap">
              <Mail className="auth-input-icon" aria-hidden="true" />
              <input
                id="login-identifier"
                type="text"
                inputMode="email"
                autoComplete="email"
                required
                aria-label="Email address"
                placeholder="Email or Mobile Number"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="auth-pill-input"
              />
            </div>

            <div className="auth-input-wrap">
              <Lock className="auth-input-icon" aria-hidden="true" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                aria-label="Password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="auth-pill-input"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-[#80738E] hover:text-[#382052] hover:bg-[#EDE4F7] transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 pb-1 text-xs">
              <label className="inline-flex items-center gap-2 text-[#51475E] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#602A91]"
                />
                <span>Remember me</span>
              </label>

              <button
                type="button"
                onClick={handleForgotPassword}
                className="font-semibold text-[#602A91] hover:text-[#8E35B5] hover:underline"
              >
                Forgot Password?
              </button>
            </div>

            <button type="submit" disabled={submitting} className="auth-submit-button">
              <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          {/* Patient-only Google Sign-In & Registration Links (per authentication policy) */}
          {selectedRole === 'PATIENT' ? (
            <div className="mt-4 space-y-3.5">
              <div className="flex items-center gap-3 text-xs text-[#80738E]">
                <span className="h-px flex-1 bg-[#E5DDED]" />
                <span>or</span>
                <span className="h-px flex-1 bg-[#E5DDED]" />
              </div>

              <button type="button" onClick={handleGoogleClick} className="auth-google-button">
                <GoogleMulticolorIcon />
                <span>Continue with Google</span>
              </button>

              <div className="text-center text-xs text-[#51475E] pt-1">
                New here?{' '}
                <Link
                  to="/register"
                  className="font-bold text-[#602A91] hover:text-[#8E35B5] hover:underline"
                >
                  Create an Account
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-5 pt-4 border-t border-[#EFE9F6] text-center text-[11px] text-[#80738E]">
              {activeRoleObj.label} credentials are issued &amp; audited by Clinic Administration.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
