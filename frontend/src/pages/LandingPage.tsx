import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  Clock,
  Layers,
  ShieldCheck,
  Ticket,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import heroBgDesktop from '../assets/clinic/landing-hero.webp';
import heroBgMobile from '../assets/clinic/landing-hero-mobile.webp';
import { LandingAboutSection } from '../components/landing/LandingAboutSection';
import { LandingContactSection } from '../components/landing/LandingContactSection';
import { LandingDoctorsSection } from '../components/landing/LandingDoctorsSection';
import { LandingFooter } from '../components/landing/LandingFooter';
import { LandingSmartAppointmentSection } from '../components/landing/LandingSmartAppointmentSection';
import { LandingWhyChooseSection } from '../components/landing/LandingWhyChooseSection';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import '../styles/landing-hero.css';
import type { Clinic, ConsultationType, Doctor } from '../types';

function BotanicalEmblem({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M20 35V12"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M20 12C20 7.8 23.6 5 27.5 5C27.5 9.2 24.4 12.2 20 12Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M20 17.5C15.2 17.5 11.5 14.2 11.5 9.6C15.8 9.6 19.8 12.9 20 17.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M20 23.5C24.8 23.5 29 20.1 29 15.3C24.5 15.3 20.2 18.7 20 23.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M20 29C14.7 29 10.5 25.4 10.5 20.5C15.2 20.5 19.7 24.1 20 29Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LandingPage() {
  const { user } = useAuth();

  const clinicsQuery = useQuery({
    queryKey: ['clinics'],
    queryFn: async () => (await api.get<{ data: Clinic[] }>('/settings/clinics')).data.data,
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get<{ data: Doctor[] }>('/doctors')).data.data,
  });

  const typesQuery = useQuery({
    queryKey: ['consultation-types'],
    queryFn: async () =>
      (await api.get<{ data: ConsultationType[] }>('/consultation-types')).data.data,
  });

  const clinic = clinicsQuery.data?.[0];

  const brandWords = (clinic?.name || 'DermCare Clinical').trim().split(/\s+/);
  const brandPrimary = brandWords[0] || 'DermCare';
  const brandSecondary =
    brandWords.length > 1
      ? brandWords[1] === 'Skin'
        ? 'Clinical'
        : brandWords.slice(1, 3).join(' ')
      : 'Clinical';

  const tokenDestination = !user
    ? '/my-appointments'
    : user.role === 'PATIENT'
      ? '/my-appointments'
      : user.role === 'DOCTOR'
        ? '/doctor'
        : user.role === 'RECEPTIONIST'
          ? '/reception'
          : '/admin';

  return (
    <div className="bg-[#FCFAFF]">
      {/* Architectural Botanical Hero Section */}
      <section className="clinic-landing-hero" aria-label="Clinic overview and appointment actions">
        <picture className="clinic-hero-picture">
          <source media="(max-width: 767px)" srcSet={heroBgMobile} />
          <img
            src={heroBgDesktop}
            alt="Luxury dermatology clinic entrance framed by warm limestone and botanical foliage"
            className="clinic-hero-background"
            fetchPriority="high"
            decoding="sync"
          />
        </picture>

        <div className="clinic-hero-overlay" aria-hidden="true" />

        {/* Architectural wall logo positioned on the curved cream clinic facade */}
        <div className="clinic-hero-wall-logo" aria-hidden="true">
          <BotanicalEmblem className="clinic-hero-wall-logo-mark" />
          <div className="clinic-hero-wall-logo-text">
            <strong>{brandPrimary}</strong>
            <span>{brandSecondary}</span>
          </div>
        </div>

        <div className="clinic-hero-content">
          {/* Upper-left branding without rectangular container */}
          <div className="clinic-hero-brand">
            <div className="clinic-hero-brand-lockup">
              <BotanicalEmblem className="clinic-hero-brand-emblem" />
              <div className="clinic-hero-brand-name">
                <span className="clinic-hero-brand-name-primary">{brandPrimary}</span>
                <span className="clinic-hero-brand-name-secondary">{brandSecondary}</span>
              </div>
            </div>
            <div className="clinic-hero-brand-tagline">SKIN · HAIR · LASER · AESTHETIC</div>
          </div>

          <h1 className="clinic-hero-title">
            Expert Skin Care.
            <em>Smarter Appointments.</em>
          </h1>

          <svg
            className="clinic-hero-underline"
            viewBox="0 0 360 14"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M3 10.5C98 3.2 238 2.2 356 8.2"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>

          <p className="clinic-hero-description">
            Personalized dermatological care with intelligent appointment booking, real-time token
            tracking and a more convenient clinic visit.
          </p>

          <div className="clinic-hero-actions">
            <Link to="/book" className="clinic-primary-button">
              <CalendarDays className="h-[17px] w-[17px] shrink-0" />
              <span>Book Appointment</span>
              <ArrowRight className="h-[16px] w-[16px] shrink-0" />
            </Link>
            <Link to={tokenDestination} className="clinic-secondary-button">
              <Ticket className="h-[17px] w-[17px] shrink-0" />
              <span>Track My Token</span>
            </Link>
          </div>

          <div className="clinic-hero-features">
            <div className="clinic-hero-feature">
              <Clock />
              <span>
                No Fixed
                <br />
                Time Slots
              </span>
            </div>
            <div className="clinic-hero-feature">
              <Layers />
              <span>
                Smart Token
                <br />
                Queue
              </span>
            </div>
            <div className="clinic-hero-feature">
              <Zap />
              <span>
                Real-time
                <br />
                Updates
              </span>
            </div>
            <div className="clinic-hero-feature">
              <ShieldCheck />
              <span>
                Expert
                <br />
                Dermatologists
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* About Us Section */}
      <LandingAboutSection clinic={clinic} />

      {/* Why Choose Us Section */}
      <LandingWhyChooseSection />

      {/* Smart Appointment & Token System Section */}
      <LandingSmartAppointmentSection />

      {/* Our Expert Doctors 3D Carousel Section */}
      <LandingDoctorsSection
        doctors={doctorsQuery.data || []}
        isLoading={doctorsQuery.isLoading}
      />

      {/* Contact & Visit Our Clinic Section */}
      <LandingContactSection clinic={clinic} doctors={doctorsQuery.data || []} />

      {/* DermCare Luxury Footer */}
      <LandingFooter
        clinic={clinic}
        doctors={doctorsQuery.data || []}
        consultationTypes={typesQuery.data || []}
      />
    </div>
  );
}
