import React from 'react';
import { Check } from 'lucide-react';
import patientBannerPhoto from '../../assets/clinic/about-lounge.webp';
import doctorBannerPhoto from '../../assets/clinic/why-choose-treatment.webp';
import receptionBannerPhoto from '../../assets/clinic/about-reception.webp';
import adminBannerPhoto from '../../assets/clinic/doctors/clinic-interior.webp';

export type BannerRoleVariant = 'patient' | 'doctor' | 'reception' | 'admin';

const ROLE_BANNER_PHOTO: Record<BannerRoleVariant, string> = {
  patient: patientBannerPhoto,
  doctor: doctorBannerPhoto,
  reception: receptionBannerPhoto,
  admin: adminBannerPhoto,
};

export function DashboardWelcomeBanner({
  variant,
  eyebrow,
  title,
  description,
  highlights,
  actions,
  rightBadge,
}: {
  variant: BannerRoleVariant;
  eyebrow?: string;
  title: string;
  description: string;
  highlights?: string[];
  actions?: React.ReactNode;
  rightBadge?: React.ReactNode;
}) {
  return (
    <section className="dashboard-banner p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-4">
      <img
        src={ROLE_BANNER_PHOTO[variant]}
        alt=""
        className="dashboard-banner-photo"
        aria-hidden="true"
      />
      <div className="dashboard-banner-mask" aria-hidden="true" />

      {/* Delicate translucent purple botanical vector accents matching lavender studio aesthetic */}
      <svg
        viewBox="0 0 260 190"
        fill="none"
        className="pointer-events-none select-none absolute -right-4 -bottom-5 w-48 sm:w-64 opacity-30"
        aria-hidden="true"
      >
        <path
          d="M210 185 C190 120, 208 65, 252 22 C230 85, 232 135, 210 185 Z"
          fill="#EDE4F7"
        />
        <path
          d="M175 190 C142 140, 146 88, 185 45 C178 102, 182 146, 175 190 Z"
          fill="#CDB7E8"
        />
        <path
          d="M130 192 C98 156, 98 112, 128 84 C126 125, 134 162, 130 192 Z"
          fill="#A17ACD"
        />
      </svg>

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-2xl space-y-2.5">
          {eyebrow && (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-[#CDB7E8]/35 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#EDE4F7]">
              {eyebrow}
            </div>
          )}

          <h1 className="font-display text-2xl sm:text-[32px] font-semibold tracking-tight text-white leading-[1.12]">
            {title}
          </h1>

          <p className="text-xs sm:text-sm text-[#EDE4F7]/90 leading-relaxed max-w-xl">
            {description}
          </p>

          {highlights && highlights.length > 0 && (
            <div className="pt-1.5 flex flex-wrap gap-2">
              {highlights.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/12 border border-white/20 text-xs font-medium text-white backdrop-blur-[2px]"
                >
                  <Check className="h-3.5 w-3.5 text-[#DDF3EA] shrink-0" aria-hidden="true" />
                  <span>{item}</span>
                </span>
              ))}
            </div>
          )}

          {actions && <div className="pt-2 flex flex-wrap items-center gap-2.5">{actions}</div>}
        </div>

        {rightBadge && <div className="relative z-10 shrink-0">{rightBadge}</div>}
      </div>
    </section>
  );
}
