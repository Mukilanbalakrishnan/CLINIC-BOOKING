import { useId, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CalendarCheck,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatClinicTime12h } from '../../lib/date';
import '../../styles/landing-footer.css';
import type { Clinic, ConsultationType, Doctor } from '../../types';
import { Modal } from '../ui/Modal';

const CURRENT_YEAR = new Date().getFullYear();

interface LandingFooterProps {
  clinic?: Clinic;
  doctors: Doctor[];
  consultationTypes?: ConsultationType[];
}

type LegalTopic = 'privacy' | 'terms' | 'refund' | null;

const QUICK_LINKS = [
  { label: 'Home', href: '/' },
  { label: 'About Us', href: '/#about' },
  { label: 'Treatments', to: '/doctors' },
  { label: 'Doctors', href: '/#specialists' },
  { label: 'Appointment', to: '/book' },
  { label: 'Contact', href: '/#contact' },
] as const;

const FALLBACK_TREATMENTS = [
  'Skin Care',
  'Hair Care',
  'Acne & Scar Treatment',
  'Pigmentation Treatment',
  'Anti-Aging Solutions',
  'General Dermatology',
] as const;

const LEGAL_COPY: Record<Exclude<LegalTopic, null>, { title: string; body: string[] }> = {
  privacy: {
    title: 'Privacy Policy',
    body: [
      'Patient medical profiles, token queue activity, and consultation records are protected under role-based server access controls.',
      'Only authorized clinical staff and the authenticated patient can access personal appointment history and prescriptions.',
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    body: [
      'Tokens are issued sequentially across online bookings and reception check-ins for the selected doctor and clinic date.',
      'Displayed consultation windows and waiting times update dynamically based on real-time consultation progress and clinic breaks.',
    ],
  },
  refund: {
    title: 'Cancellation & Refund Policy',
    body: [
      'Patients may cancel or reschedule eligible appointments through the portal according to clinic cancellation window settings.',
      'Verified fee refunds for cancelled prepaid appointments are processed directly through Clinic Administration payment records.',
    ],
  },
};

function IlluminatedBrandEmblem({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 54" fill="none" className={className} aria-hidden="true">
      <path
        d="M28 6 C14 14, 10 26, 11 40 C17 37, 22 33, 25 27"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M28 6 C35 16, 36 28, 30 37 C33 41, 32 45, 27 48"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M17 24 C21 20, 26 19, 30 22"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M18 32 C22 29, 27 29, 31 31"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function FooterSkincareVectorDecor({ uid }: { uid: string }) {
  return (
    <div className="footer-skincare-decoration" aria-hidden="true">
      <svg viewBox="0 0 240 165" className="w-full h-auto overflow-visible">
        <defs>
          <radialGradient id={`stone-grad-${uid}`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#656d69" />
            <stop offset="60%" stopColor="#2d3330" />
            <stop offset="100%" stopColor="#141816" />
          </radialGradient>
          <linearGradient id={`jar-glass-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="50%" stopColor="#F5F0FC" />
            <stop offset="100%" stopColor="#E5DDED" />
          </linearGradient>
          <radialGradient id={`cream-top-${uid}`} cx="45%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="75%" stopColor="#FCFAFF" />
            <stop offset="100%" stopColor="#EDE4F7" />
          </radialGradient>
        </defs>

        {/* Contact shadow on teal ribbon */}
        <ellipse cx="132" cy="146" rx="92" ry="15" fill="rgba(0, 0, 0, 0.35)" />

        {/* Three stacked dark charcoal spa stones behind the cream jar */}
        <ellipse
          cx="176"
          cy="118"
          rx="48"
          ry="20"
          fill={`url(#stone-grad-${uid})`}
          stroke="rgba(205, 183, 232, 0.25)"
          strokeWidth="0.9"
        />
        <ellipse
          cx="180"
          cy="89"
          rx="39"
          ry="16.5"
          fill={`url(#stone-grad-${uid})`}
          stroke="rgba(205, 183, 232, 0.28)"
          strokeWidth="0.9"
        />
        <ellipse
          cx="183"
          cy="64"
          rx="28"
          ry="12.5"
          fill={`url(#stone-grad-${uid})`}
          stroke="rgba(205, 183, 232, 0.32)"
          strokeWidth="0.9"
        />

        {/* Open frosted ivory cosmetic cream jar in foreground */}
        <path
          d="M 48 100 L 48 134 C 48 145, 76 151, 108 151 C 140 151, 168 145, 168 134 L 168 100 Z"
          fill={`url(#jar-glass-${uid})`}
          stroke="rgba(205, 183, 232, 0.5)"
          strokeWidth="1"
        />
        <ellipse cx="108" cy="100" rx="60" ry="15" fill="#FCFAFF" stroke="#CDB7E8" strokeWidth="1" />
        {/* Smooth whipped white cream inside jar */}
        <path
          d="M 56 100 C 66 86, 92 78, 108 70 C 118 82, 146 86, 160 100 C 144 108, 72 108, 56 100 Z"
          fill={`url(#cream-top-${uid})`}
        />
      </svg>
    </div>
  );
}

function deriveWorkingHours(doctors: Doctor[]) {
  const activeSchedules = doctors.flatMap((d) => (d.schedules || []).filter((s) => s.isActive));
  const monSat = activeSchedules.filter((s) => s.dayOfWeek >= 1 && s.dayOfWeek <= 6);
  const sunday = activeSchedules.filter((s) => s.dayOfWeek === 0);

  const summarizeRange = (list: typeof activeSchedules) => {
    if (list.length === 0) return null;
    const minStart = list.reduce((min, s) => (s.startTime < min ? s.startTime : min), list[0].startTime);
    const maxEnd = list.reduce((max, s) => (s.endTime > max ? s.endTime : max), list[0].endTime);
    return `${formatClinicTime12h(minStart)} – ${formatClinicTime12h(maxEnd)}`;
  };

  return {
    monSatLabel: summarizeRange(monSat) || 'Consult Specialist Schedule',
    sundayLabel: summarizeRange(sunday) || 'By Appointment / Closed',
  };
}

export function LandingFooter({
  clinic,
  doctors,
  consultationTypes = [],
}: LandingFooterProps) {
  const uid = useId().replace(/:/g, '');
  const topSageId = `footerTopSage-${uid}`;
  const topGoldId = `footerTopGold-${uid}`;
  const bottomGoldId = `footerGoldGradient-${uid}`;
  const [legalTopic, setLegalTopic] = useState<LegalTopic>(null);

  const clinicName = clinic?.name || 'DermCare Skin & Hair Clinic';
  const phoneDisplay = clinic?.phone || '+91-80-4120-8800';
  const telHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '')}`;
  const whatsappHref = `https://wa.me/${phoneDisplay.replace(/\D/g, '')}`;
  const emailDisplay = clinic?.email || 'care@dermcare.clinic';
  const emailHref = `mailto:${emailDisplay}`;
  const fullAddress = clinic
    ? `${clinic.address}, ${clinic.city}`
    : '42 Residency Road, Indiranagar, Bengaluru';
  const mapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${clinicName}, ${fullAddress}`
  )}`;

  const { monSatLabel, sundayLabel } = useMemo(() => deriveWorkingHours(doctors), [doctors]);

  const treatmentItems =
    consultationTypes.length > 0
      ? consultationTypes.slice(0, 6).map((ct) => ct.name)
      : [...FALLBACK_TREATMENTS];

  return (
    <footer className="dermcare-footer" aria-label="Clinic footer">
      {/* Top Layered Organic Sage, Emerald & Champagne-Gold Transition Waves */}
      <svg
        viewBox="0 0 1440 110"
        preserveAspectRatio="none"
        className="footer-top-waves"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={topSageId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7952A3" />
            <stop offset="55%" stopColor="#EDE4F7" />
            <stop offset="100%" stopColor="#8E35B5" />
          </linearGradient>
          <linearGradient id={topGoldId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7952A3" />
            <stop offset="50%" stopColor="#CDB7E8" />
            <stop offset="100%" stopColor="#8E35B5" />
          </linearGradient>
        </defs>

        <path
          d="M0 0 H1440 V45 C1220 5 1090 20 900 35 C700 60 610 100 420 55 C250 10 180 100 0 55 Z"
          fill={`url(#${topSageId})`}
        />
        <path
          d="M0 65 C180 120 230 5 360 30 C510 65 530 100 720 25 C940 -40 1160 40 1440 0 V110 H0 Z"
          fill="#382052"
        />
        <path
          d="M0 65 C180 120 230 5 360 30 C510 65 530 100 720 25"
          fill="none"
          stroke={`url(#${topGoldId})`}
          strokeWidth="1.4"
        />
      </svg>

      {/* Five-Column Main Desktop Content Grid */}
      <div className="footer-main">
        {/* Column 1: Brand Identity & Social Links */}
        <div className="footer-col footer-col--brand">
          <div className="footer-brand-lockup">
            <IlluminatedBrandEmblem className="footer-brand-emblem" />
            <div>
              <div className="footer-brand-title">DermCare</div>
              <div className="footer-brand-subtitle">Skin &amp; Hair Clinic</div>
            </div>
          </div>

          <p className="footer-brand-copy">
            Advanced dermatology and hair care solutions for healthy, radiant skin and hair.
          </p>

          <div className="footer-socials" aria-label="Clinic social links">
            <a
              href="https://instagram.com"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-social-btn"
              aria-label="Instagram"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
              </svg>
            </a>
            <a
              href="https://facebook.com"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-social-btn"
              aria-label="Facebook"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
                <path d="M13.5 9H16V6h-2.5C11.57 6 10 7.57 10 9.5V11H8v3h2v7h3v-7h2.3l.7-3H13v-1.5c0-.28.22-.5.5-.5Z" />
              </svg>
            </a>
            <a
              href="https://youtube.com"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-social-btn"
              aria-label="YouTube"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4" aria-hidden="true">
                <rect x="2.5" y="5" width="19" height="14" rx="4" />
                <path d="M10 9.5L15.5 12L10 14.5V9.5Z" fill="currentColor" stroke="none" />
              </svg>
            </a>
            <a
              href="https://linkedin.com"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-social-btn"
              aria-label="LinkedIn"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
                <circle cx="6.5" cy="6.5" r="1.6" />
                <rect x="5" y="10" width="3" height="9" rx="0.6" />
                <path d="M11 10h2.8v1.3c.5-.8 1.5-1.5 2.8-1.5 2.2 0 3.4 1.4 3.4 3.9V19h-3v-4.7c0-1.2-.5-1.9-1.5-1.9s-1.5.7-1.5 1.9V19h-3v-9Z" />
              </svg>
            </a>
          </div>
        </div>

        {/* Column 2: Quick Links */}
        <div className="footer-col footer-col--divided">
          <h3 className="footer-column-heading">Quick Links</h3>
          <ul className="footer-nav-list">
            {QUICK_LINKS.map((item) => (
              <li key={item.label}>
                {'to' in item ? (
                  <Link to={item.to} className="footer-link">
                    {item.label}
                  </Link>
                ) : (
                  <a href={item.href} className="footer-link">
                    {item.label}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>

        {/* Column 3: Our Treatments */}
        <div className="footer-col footer-col--divided">
          <h3 className="footer-column-heading">Our Treatments</h3>
          <ul className="footer-nav-list">
            {treatmentItems.map((name) => (
              <li key={name}>
                <Link to="/doctors" className="footer-link">
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Column 4: Contact Us */}
        <div className="footer-col footer-col--divided footer-col--contact">
          <h3 className="footer-column-heading">Contact Us</h3>
          <div className="footer-contact-list">
            <a href={telHref} className="footer-contact-item" aria-label={`Call ${phoneDisplay}`}>
              <Phone className="footer-contact-icon" aria-hidden="true" />
              <span>{phoneDisplay}</span>
            </a>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-contact-item"
              aria-label={`WhatsApp ${phoneDisplay}`}
            >
              <MessageCircle className="footer-contact-icon" aria-hidden="true" />
              <span>{phoneDisplay}</span>
            </a>

            <a href={emailHref} className="footer-contact-item" aria-label={`Email ${emailDisplay}`}>
              <Mail className="footer-contact-icon" aria-hidden="true" />
              <span>{emailDisplay}</span>
            </a>

            <a
              href={mapHref}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-contact-item"
              aria-label={`Open ${fullAddress} in Maps`}
            >
              <MapPin className="footer-contact-icon" aria-hidden="true" />
              <span>{fullAddress}</span>
            </a>
          </div>
        </div>

        {/* Column 5: Clinic Hours & Mint CTA */}
        <div className="footer-col footer-col--divided footer-col--hours">
          <h3 className="footer-column-heading">Clinic Hours</h3>
          <div className="footer-hours-list">
            <div className="footer-hours-item">
              <Clock className="footer-contact-icon" aria-hidden="true" />
              <div>
                <div className="footer-hours-day">Mon – Sat</div>
                <div className="footer-hours-time">{monSatLabel}</div>
              </div>
            </div>

            <div className="footer-hours-item">
              <Calendar className="footer-contact-icon" aria-hidden="true" />
              <div>
                <div className="footer-hours-day">Sunday</div>
                <div className="footer-hours-time">{sundayLabel}</div>
              </div>
            </div>
          </div>

          <Link to="/book" className="footer-appointment-button">
            <CalendarCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Book Appointment</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Bottom 4-Layer Silk Flowing Waves & Champagne-Gold Rim Trace */}
      <svg
        viewBox="0 0 1440 140"
        preserveAspectRatio="none"
        className="footer-bottom-waves"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bottomGoldId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(121, 82, 163, 0.35)" />
            <stop offset="22%" stopColor="#CDB7E8" />
            <stop offset="48%" stopColor="rgba(205, 183, 232, 0.65)" />
            <stop offset="100%" stopColor="rgba(161, 122, 205, 0.3)" />
          </linearGradient>
        </defs>

        {/* Layer 1: Dark teal rear wave */}
        <path
          d="M 0 38 C 280 95, 580 120, 920 84 C 1180 56, 1340 82, 1440 105 L 1440 140 L 0 140 Z"
          fill="#382052"
        />
        {/* Layer 2: Translucent medical teal fold */}
        <path
          d="M 0 60 C 220 35, 420 112, 760 110 C 1030 108, 1220 42, 1440 82 L 1440 140 L 0 140 Z"
          fill="rgba(121, 82, 163, 0.48)"
        />
        {/* Layer 3: Mint-aqua illuminated wave */}
        <path
          d="M 0 72 C 160 120, 340 78, 560 108 C 820 142, 1020 38, 1280 76 C 1360 88, 1410 100, 1440 112 L 1440 140 L 0 140 Z"
          fill="rgba(205, 183, 232, 0.36)"
        />
        {/* Layer 4: Luminous aqua-mint curve strongest along lower-left */}
        <path
          d="M 0 88 C 190 126, 310 66, 540 105 C 740 138, 920 118, 1140 94"
          stroke={`url(#${bottomGoldId})`}
          className="footer-gold-wave"
        />
      </svg>

      {/* Bottom-Right Skincare Jar & Spa Stones Composition */}
      <FooterSkincareVectorDecor uid={uid} />

      {/* Copyright & Legal Bar */}
      <div className="footer-legal-bar">
        <div className="footer-legal-inner">
          <div>© {CURRENT_YEAR} {clinicName}. All Rights Reserved.</div>

          <div className="footer-legal-links">
            <button
              type="button"
              onClick={() => setLegalTopic('privacy')}
              className="footer-legal-btn"
            >
              Privacy Policy
            </button>
            <span className="footer-legal-sep" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => setLegalTopic('terms')}
              className="footer-legal-btn"
            >
              Terms &amp; Conditions
            </button>
            <span className="footer-legal-sep" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => setLegalTopic('refund')}
              className="footer-legal-btn"
            >
              Refund Policy
            </button>
          </div>
        </div>
      </div>

      {/* Inline Policy Detail Dialog (Preserves clean routes without dead # anchors) */}
      <Modal
        open={Boolean(legalTopic)}
        onClose={() => setLegalTopic(null)}
        title={legalTopic ? LEGAL_COPY[legalTopic].title : ''}
        subtitle={clinicName}
        maxWidth="max-w-lg"
      >
        {legalTopic && (
          <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
            {LEGAL_COPY[legalTopic].body.map((para) => (
              <p key={para}>{para}</p>
            ))}
          </div>
        )}
      </Modal>
    </footer>
  );
}
