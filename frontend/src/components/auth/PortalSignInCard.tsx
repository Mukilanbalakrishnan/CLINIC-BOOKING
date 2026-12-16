import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../lib/api';
import type { RoleName } from '../../types';
import { defaultRouteForRole } from '../layout/AppShell';

export interface RolePortalOption {
  role: RoleName;
  label: string;
  shortLabel: string;
  scopeBadge: string;
  description: string;
  defaultEmail: string;
  icon: React.ReactNode;
}

export const PORTAL_ROLE_OPTIONS: RolePortalOption[] = [
  {
    role: 'PATIENT',
    label: 'Patient Portal',
    shortLabel: 'Patient',
    scopeBadge: 'Self-Service Queue',
    description:
      'Request next-available tokens, check in on arrival, and follow real-time consultation windows.',
    defaultEmail: 'patient@dermcare.clinic',
    icon: <UserCheck className="h-4 w-4" />,
  },
  {
    role: 'RECEPTIONIST',
    label: 'Reception Desk',
    shortLabel: 'Reception',
    scopeBadge: 'Front-Desk Operations',
    description:
      'Register walk-ins, verify arrivals, manage emergency entries, and collect consultation fees.',
    defaultEmail: 'reception@dermcare.clinic',
    icon: <Users className="h-4 w-4" />,
  },
  {
    role: 'DOCTOR',
    label: 'Doctor Console',
    shortLabel: 'Doctor',
    scopeBadge: 'Clinical Room',
    description:
      'Inspect daily patient queues, run timed consultations, and toggle clinical availability.',
    defaultEmail: 'dr.meera@dermcare.clinic',
    icon: <Stethoscope className="h-4 w-4" />,
  },
  {
    role: 'CLINIC_ADMIN',
    label: 'Clinic Admin',
    shortLabel: 'Clinic Admin',
    scopeBadge: 'Clinic Command',
    description:
      'Configure specialists, schedules, treatments, staff permissions, collections, and Excel exports.',
    defaultEmail: 'admin@dermcare.clinic',
    icon: <ShieldCheck className="h-4 w-4" />,
  },
  {
    role: 'SUPER_ADMIN',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    scopeBadge: 'Enterprise Governance',
    description:
      'Oversee multi-clinic architecture, global settings, RBAC policies, and immutable audit logs.',
    defaultEmail: 'superadmin@dermcare.clinic',
    icon: <Lock className="h-4 w-4" />,
  },
];

const QUICK_DOCTORS = [
  { name: 'Dr. Meera', email: 'dr.meera@dermcare.clinic' },
  { name: 'Dr. Arjun', email: 'dr.arjun@dermcare.clinic' },
  { name: 'Dr. Kavya', email: 'dr.kavya@dermcare.clinic' },
];

export function PortalSignInCard({
  variant = 'standalone',
  includeRegisterTab = false,
  onRoleChange,
}: {
  variant?: 'landing' | 'standalone';
  includeRegisterTab?: boolean;
  onRoleChange?: (role: RolePortalOption) => void;
}) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [selectedRole, setSelectedRole] = useState<RoleName>('PATIENT');
  const [email, setEmail] = useState('patient@dermcare.clinic');
  const [password, setPassword] = useState('Clinic@2026!');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [regForm, setRegForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    skinType: '',
  });
  const [showRegPassword, setShowRegPassword] = useState(false);

  const activeRoleMeta =
    PORTAL_ROLE_OPTIONS.find((r) => r.role === selectedRole) || PORTAL_ROLE_OPTIONS[0];

  const handleSelectRole = (opt: RolePortalOption) => {
    setSelectedRole(opt.role);
    setAuthTab('login');
    setEmail(opt.defaultEmail);
    setPassword('Clinic@2026!');
    setAuthError(null);
    onRoleChange?.(opt);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      navigate(defaultRouteForRole(loggedIn.role));
    } catch (err) {
      setAuthError(getApiErrorMessage(err, 'Invalid email or password. Please verify and retry.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      await register({
        fullName: regForm.fullName,
        email: regForm.email,
        phone: regForm.phone,
        password: regForm.password,
        skinType: regForm.skinType || undefined,
      });
      navigate('/book');
    } catch (err) {
      setAuthError(getApiErrorMessage(err, 'Could not complete registration.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (user && variant === 'landing') {
    const initials = user.fullName
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('');
    return (
      <div className="surface-elevated p-5 sm:p-9 space-y-6">
        <div className="flex items-center gap-4">
          <div className="h-13 w-13 rounded-2xl bg-[#091918] text-white flex items-center justify-center font-semibold text-base shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#0B524C] font-semibold">
              Verified · {user.role.replace(/_/g, ' ')}
            </div>
            <div className="font-display text-2xl font-medium text-[#0C1414] truncate mt-0.5">
              {user.fullName}
            </div>
            <div className="text-xs text-slate-500 truncate">{user.email}</div>
          </div>
        </div>

        <div className="h-px bg-stone-200" />

        <div className="space-y-3">
          <Link
            to={defaultRouteForRole(user.role)}
            className="btn-clinical w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#0B524C] rounded-xl hover:bg-[#083F3A]"
          >
            <span>Enter my workspace</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          {user.role === 'PATIENT' && (
            <Link
              to="/book"
              className="btn-clinical w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 text-sm font-medium text-[#0C1414] bg-[#F3F1EC] border border-stone-200 rounded-xl hover:bg-stone-200/70"
            >
              <span>Request next token</span>
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={variant === 'landing' ? 'surface-elevated p-4 sm:p-9' : 'w-full'}>
      {/* Executive Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0B524C] font-semibold mb-1">
            {authTab === 'login' ? activeRoleMeta.scopeBadge : 'Patient Onboarding'}
          </div>
          <h2 className="font-display text-2xl sm:text-[28px] font-medium text-[#0C1414] leading-tight">
            {authTab === 'login' ? 'Sign in to DermCare' : 'Register patient profile'}
          </h2>
        </div>

        {includeRegisterTab && (
          <div className="inline-flex p-1 rounded-xl bg-[#F3F1EC] border border-stone-200/90 text-xs font-medium shrink-0">
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setAuthError(null);
              }}
              className={`min-h-[34px] px-3.5 rounded-lg transition-all ${
                authTab === 'login'
                  ? 'bg-white text-[#0C1414] shadow-xs border border-stone-200 font-semibold'
                  : 'text-slate-600 hover:text-[#0C1414]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                setAuthError(null);
              }}
              className={`min-h-[34px] px-3.5 rounded-lg transition-all ${
                authTab === 'register'
                  ? 'bg-white text-[#0C1414] shadow-xs border border-stone-200 font-semibold'
                  : 'text-slate-600 hover:text-[#0C1414]'
              }`}
            >
              New patient
            </button>
          </div>
        )}
      </div>

      {authError && (
        <div
          role="alert"
          className="mb-5 px-4 py-3 text-xs font-medium text-rose-900 bg-rose-50 border border-rose-200 rounded-xl"
        >
          {authError}
        </div>
      )}

      {authTab === 'login' ? (
        <div className="space-y-5">
          {/* Architectural Role Switcher */}
          <div>
            <div className="p-1.5 rounded-2xl bg-[#F3F1EC] border border-stone-200/80 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {PORTAL_ROLE_OPTIONS.map((opt) => {
                const active = selectedRole === opt.role;
                return (
                  <button
                    key={opt.role}
                    type="button"
                    onClick={() => handleSelectRole(opt)}
                    className={`min-h-[42px] flex items-center gap-2 px-3 py-2 rounded-xl text-xs transition-all text-left ${
                      active
                        ? 'bg-[#091918] text-white font-semibold shadow-sm'
                        : 'text-slate-700 hover:text-[#0C1414] hover:bg-white/75 font-medium'
                    }`}
                  >
                    <span className={active ? 'text-[#C8A97E]' : 'text-slate-400'}>{opt.icon}</span>
                    <span className="truncate">{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-600 mt-3 leading-relaxed">
              {activeRoleMeta.description}
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor={`email-${variant}`}
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Email address
              </label>
              <input
                id={`email-${variant}`}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[46px] px-4 py-2.5 text-sm text-[#0C1414] bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#0B524C] focus:ring-3 focus:ring-[#0B524C]/12 transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor={`password-${variant}`}
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                {selectedRole !== 'PATIENT' && (
                  <span className="text-[11px] text-slate-400">Admin-managed credential</span>
                )}
              </div>
              <div className="relative">
                <input
                  id={`password-${variant}`}
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[46px] pl-4 pr-11 py-2.5 text-sm text-[#0C1414] bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#0B524C] focus:ring-3 focus:ring-[#0B524C]/12 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-stone-100 transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {selectedRole === 'DOCTOR' && (
              <div className="pt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="mr-0.5">Active physicians:</span>
                {QUICK_DOCTORS.map((d) => {
                  const isDoc = email === d.email;
                  return (
                    <button
                      key={d.email}
                      type="button"
                      onClick={() => setEmail(d.email)}
                      className={`px-2.5 py-1 rounded-lg border text-xs transition-colors ${
                        isDoc
                          ? 'border-[#0B524C] bg-[#0B524C]/8 text-[#0B524C] font-semibold'
                          : 'border-stone-200 bg-[#FAF9F6] text-slate-600 hover:border-stone-300'
                      }`}
                    >
                      {d.name}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-clinical group w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#0B524C] rounded-xl hover:bg-[#083F3A] disabled:opacity-50"
            >
              <span>{submitting ? 'Authenticating...' : `Access ${activeRoleMeta.label}`}</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </form>

          {!includeRegisterTab && (
            <div className="pt-3 border-t border-stone-200/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                First visit to DermCare?{' '}
                <Link to="/register" className="font-semibold text-[#0B524C] hover:underline">
                  Create patient profile
                </Link>
              </span>
              <Link to="/doctors" className="text-slate-500 hover:text-[#0C1414] transition-colors">
                View specialists
              </Link>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleRegisterSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="reg-fullname"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Full name
            </label>
            <input
              id="reg-fullname"
              required
              value={regForm.fullName}
              onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
              placeholder="Ananya Sharma"
              className="w-full min-h-[46px] px-4 py-2.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#0B524C] focus:ring-3 focus:ring-[#0B524C]/12"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="reg-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Email address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={regForm.email}
                onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                placeholder="you@example.com"
                className="w-full min-h-[46px] px-4 py-2.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#0B524C] focus:ring-3 focus:ring-[#0B524C]/12"
              />
            </div>
            <div>
              <label
                htmlFor="reg-phone"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Mobile number
              </label>
              <input
                id="reg-phone"
                required
                value={regForm.phone}
                onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                placeholder="+91 98xxx xxxxx"
                className="w-full min-h-[46px] px-4 py-2.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#0B524C] focus:ring-3 focus:ring-[#0B524C]/12"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="reg-skintype"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Skin profile (optional)
              </label>
              <input
                id="reg-skintype"
                value={regForm.skinType}
                onChange={(e) => setRegForm({ ...regForm, skinType: e.target.value })}
                placeholder="Sensitive, combination"
                className="w-full min-h-[46px] px-4 py-2.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#0B524C] focus:ring-3 focus:ring-[#0B524C]/12"
              />
            </div>
            <div>
              <label
                htmlFor="reg-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Password (min 8 chars)
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  className="w-full min-h-[46px] pl-4 pr-11 py-2.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#0B524C] focus:ring-3 focus:ring-[#0B524C]/12"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword(!showRegPassword)}
                  aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-stone-100 transition-colors"
                >
                  {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-clinical group w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#0B524C] rounded-xl hover:bg-[#083F3A] disabled:opacity-50"
          >
            <span>{submitting ? 'Creating account...' : 'Create account & book visit'}</span>
            <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>
        </form>
      )}
    </div>
  );
}
