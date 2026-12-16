import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { z } from 'zod';
import { AuthSplitLayout } from '../components/auth/AuthSplitLayout';
import { useAuth } from '../contexts/AuthContext';
import { getApiErrorMessage } from '../lib/api';

const registerSchema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email is required'),
  phone: z.string().min(7, 'Valid phone number is required'),
  password: z.string().min(8, 'Minimum 8 characters'),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
  skinType: z.string().optional(),
  allergies: z.string().optional(),
});

type RegisterForm = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterForm) => {
    setError(null);
    try {
      await registerUser({
        ...values,
        dateOfBirth: values.dateOfBirth || undefined,
      });
      navigate('/book');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Registration failed'));
    }
  };

  return (
    <AuthSplitLayout
      headline="Patient registration for faster clinic visits."
      subline="Create your patient record once to request consultation tokens online, follow live wait windows, and keep visit history in one place."
      visual="/images/treatment-suite.jpg"
      badgeText="Patient Onboarding"
    >
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl sm:text-[26px] font-medium text-slate-900 leading-tight">
            Create your patient account
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Online and front-desk visits connect to the same clinical patient file.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="px-4 py-3 text-xs font-medium text-rose-900 bg-rose-50/90 border border-rose-200 rounded-xl"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="rp-fullName" className="block text-xs font-medium text-slate-700 mb-1.5">
              Full name
            </label>
            <input
              id="rp-fullName"
              {...register('fullName')}
              placeholder="Ananya Sharma"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-teal-700 focus:ring-3 focus:ring-teal-700/12"
            />
            {errors.fullName && (
              <p className="text-xs text-rose-600 mt-1">{errors.fullName.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="rp-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Email address
            </label>
            <input
              id="rp-email"
              type="email"
              {...register('email')}
              placeholder="you@example.com"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-teal-700 focus:ring-3 focus:ring-teal-700/12"
            />
            {errors.email && (
              <p className="text-xs text-rose-600 mt-1">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="rp-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
              Mobile number
            </label>
            <input
              id="rp-phone"
              {...register('phone')}
              placeholder="+91 98xxx xxxxx"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-teal-700 focus:ring-3 focus:ring-teal-700/12"
            />
            {errors.phone && (
              <p className="text-xs text-rose-600 mt-1">{errors.phone.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="rp-dob" className="block text-xs font-medium text-slate-700 mb-1.5">
              Date of birth
            </label>
            <input
              id="rp-dob"
              type="date"
              {...register('dateOfBirth')}
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-teal-700 focus:ring-3 focus:ring-teal-700/12"
            />
          </div>

          <div>
            <label htmlFor="rp-gender" className="block text-xs font-medium text-slate-700 mb-1.5">
              Gender
            </label>
            <select
              id="rp-gender"
              {...register('gender')}
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-teal-700 focus:ring-3 focus:ring-teal-700/12"
            >
              <option value="">Select</option>
              <option value="FEMALE">Female</option>
              <option value="MALE">Male</option>
              <option value="OTHER">Other</option>
              <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
            </select>
          </div>

          <div>
            <label htmlFor="rp-skinType" className="block text-xs font-medium text-slate-700 mb-1.5">
              Skin type (optional)
            </label>
            <input
              id="rp-skinType"
              {...register('skinType')}
              placeholder="Sensitive, oily, dry"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-teal-700 focus:ring-3 focus:ring-teal-700/12"
            />
          </div>

          <div>
            <label htmlFor="rp-allergies" className="block text-xs font-medium text-slate-700 mb-1.5">
              Known allergies (optional)
            </label>
            <input
              id="rp-allergies"
              {...register('allergies')}
              placeholder="None reported"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-teal-700 focus:ring-3 focus:ring-teal-700/12"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="rp-password" className="block text-xs font-medium text-slate-700 mb-1.5">
              Password (minimum 8 characters)
            </label>
            <div className="relative">
              <input
                id="rp-password"
                type={showPassword ? 'text' : 'password'}
                {...register('password')}
                className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-teal-700 focus:ring-3 focus:ring-teal-700/12"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-rose-600 mt-1">{errors.password.message}</p>
            )}
          </div>

          <div className="sm:col-span-2 pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn-clinical group w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-50"
            >
              <span>{isSubmitting ? 'Creating account...' : 'Create account & continue'}</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>
        </form>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-teal-800 hover:underline">
              Sign in here
            </Link>
          </span>
          <Link to="/book" className="text-slate-500 hover:text-slate-900 transition-colors">
            View booking portal
          </Link>
        </div>
      </div>
    </AuthSplitLayout>
  );
}
