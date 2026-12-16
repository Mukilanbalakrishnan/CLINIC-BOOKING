import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MapPin, Clock, ShieldCheck } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Clinic } from '../../types';

export function AuthSplitLayout({
  headline,
  subline,
  visual = '/images/clinic-interior.jpg',
  badgeText = 'Clinical Suite · Bengaluru',
  children,
}: {
  headline: string;
  subline: string;
  visual?: string;
  badgeText?: string;
  children: React.ReactNode;
}) {
  const clinicsQuery = useQuery({
    queryKey: ['clinics'],
    queryFn: async () => (await api.get<{ data: Clinic[] }>('/settings/clinics')).data.data,
  });
  const clinic = clinicsQuery.data?.[0];

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-white grid grid-cols-1 lg:grid-cols-12 foldable-hinge-grid">
      {/* Left Deep Obsidian-Emerald Architectural Wing */}
      <aside className="lg:col-span-5 xl:col-span-5 min-w-0 bg-[#091918] text-white architectural-grid border-b lg:border-b-0 lg:border-r border-white/10 px-4 sm:px-10 lg:px-12 py-8 lg:py-12 flex flex-col justify-between gap-8 animate-hero-enter">
        <div className="space-y-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-medium text-white/75 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Clinic overview</span>
            </Link>
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#C8A97E]">
              {badgeText}
            </span>
          </div>

          <div className="space-y-3.5">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-normal text-white leading-[1.12]">
              {headline}
            </h1>
            <p className="text-sm sm:text-[15px] text-white/70 leading-relaxed max-w-md">
              {subline}
            </p>
          </div>

          <div className="hidden sm:block relative overflow-hidden rounded-2xl border border-white/15 bg-[#102624]">
            <img
              src={visual}
              alt="DermCare Clinical Institute suite"
              className="w-full h-56 lg:h-64 object-cover transition-transform duration-700 hover:scale-[1.03]"
            />
          </div>
        </div>

        <div className="pt-5 border-t border-white/12 space-y-3 text-xs text-white/70">
          {clinic && (
            <div className="flex items-center gap-2.5">
              <MapPin className="h-3.5 w-3.5 text-[#C8A97E] shrink-0" />
              <span>
                {clinic.name} · {clinic.address}, {clinic.city}
              </span>
            </div>
          )}
          <div className="flex items-center gap-2.5">
            <Clock className="h-3.5 w-3.5 text-[#C8A97E] shrink-0" />
            <span>Sequential queue & live telemetry synced in Asia/Kolkata</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#C8A97E] shrink-0" />
            <span>Server-verified RBAC for patients, clinical desk & specialists</span>
          </div>
        </div>
      </aside>

      {/* Right Spacious Gallery Form Canvas */}
      <section className="lg:col-span-7 xl:col-span-7 min-w-0 flex items-center justify-center px-3 sm:px-8 lg:px-14 py-8 lg:py-14 bg-[#FAF9F6] animate-hero-enter-delay">
        <div className="w-full max-w-[500px] surface-elevated p-4 sm:p-9">{children}</div>
      </section>
    </div>
  );
}
