import { useId, useMemo } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  CalendarClock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import clinicReceptionImg from '../../assets/clinic/contact/clinic-reception.webp';
import { formatClinicTime12h } from '../../lib/date';
import '../../styles/landing-contact.css';
import type { Clinic, Doctor } from '../../types';

interface LandingContactSectionProps {
  clinic?: Clinic;
  doctors: Doctor[];
}

function ContactWallEmblem({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <path d="M20 35V12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M20 12C20 7.8 23.6 5 27.5 5C27.5 9.2 24.4 12.2 20 12Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M20 17.5C15.2 17.5 11.5 14.2 11.5 9.6C15.8 9.6 19.8 12.9 20 17.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M20 23.5C24.8 23.5 29 20.1 29 15.3C24.5 15.3 20.2 18.7 20 23.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M20 29C14.7 29 10.5 25.4 10.5 20.5C15.2 20.5 19.7 24.1 20 29Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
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
    sundayLabel: summarizeRange(sunday) || 'Closed',
  };
}

export function LandingContactSection({ clinic, doctors }: LandingContactSectionProps) {
  const uid = useId().replace(/:/g, '');
  const bottomGradId = `contact-bottom-grad-${uid}`;

  const clinicName = clinic?.name || 'DermCare Clinical Institute';
  const brandWords = clinicName.trim().split(/\s+/);
  const brandPrimary = brandWords[0] || 'DermCare';
  const brandSecondary =
    brandWords.length > 1
      ? brandWords[1] === 'Skin'
        ? 'Clinical'
        : brandWords.slice(1, 3).join(' ')
      : 'Clinical';

  const phoneDisplay = clinic?.phone || '+91-80-4120-8800';
  const telHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '')}`;
  const whatsappDigits = phoneDisplay.replace(/\D/g, '');
  const whatsappHref = `https://wa.me/${whatsappDigits}`;
  const emailDisplay = clinic?.email || 'care@dermcare.clinic';
  const emailHref = `mailto:${emailDisplay}`;

  const fullAddress = clinic
    ? `${clinic.address}, ${clinic.city}`
    : '42 Residency Road, Indiranagar, Bengaluru';
  const mapSearchHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${clinicName}, ${fullAddress}`
  )}`;

  const { monSatLabel, sundayLabel } = useMemo(() => deriveWorkingHours(doctors), [doctors]);

  return (
    <section
      id="contact"
      className="clinic-contact-section"
      aria-labelledby="clinic-contact-heading"
    >
      {/* Fixed 0-size SVG defining exact objectBoundingBox organic clipPath required by CSS */}
      <svg width="0" height="0" aria-hidden="true" className="absolute pointer-events-none">
        <defs>
          <clipPath id="clinic-contact-mask" clipPathUnits="objectBoundingBox">
            <path d="M0.42,0 C0.20,0.03 0.03,0.19 0.02,0.39 C-0.01,0.60 0.13,0.78 0.34,0.89 C0.56,1.00 0.82,0.98 1,0.88 L1,0 Z" />
          </clipPath>
        </defs>
      </svg>

      {/* Layer 5: Three Overlapping Bottom Organic Teal & Mint Waves */}
      <svg
        className="contact-bottom-waves"
        viewBox="0 0 1440 200"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bottomGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#382052" />
            <stop offset="55%" stopColor="#602A91" />
            <stop offset="100%" stopColor="#7952A3" />
          </linearGradient>
        </defs>
        {/* Rear wave: Soft mint-sage */}
        <path
          d="M 0 135 C 290 65, 580 175, 920 110 C 1180 60, 1340 100, 1440 132 L 1440 200 L 0 200 Z"
          fill="rgba(205, 183, 232, 0.4)"
        />
        {/* Middle wave: Translucent aqua-mint */}
        <path
          d="M 0 154 C 330 105, 650 185, 1020 128 C 1240 94, 1365 118, 1440 146 L 1440 200 L 0 200 Z"
          fill="rgba(229, 216, 245, 0.56)"
        />
        {/* Front wave: Deep medical teal gradient with aqua highlight */}
        <path
          d="M 0 165 C 260 120, 480 182, 820 176 C 1110 170, 1280 138, 1440 160 L 1440 200 L 0 200 Z"
          fill={`url(#${bottomGradId})`}
        />
        <path
          d="M 0 163 C 260 118, 480 180, 820 174 C 1110 168, 1280 136, 1440 158"
          fill="none"
          stroke="#CDB7E8"
          strokeWidth="1.5"
          opacity="0.78"
        />
      </svg>

      <div className="clinic-contact-inner">
        {/* Left 50%: Contact Hierarchy, Details, Working Hours & CTA */}
        <div className="clinic-contact-content">
          <div className="contact-eyebrow">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Visit Our Clinic</span>
          </div>

          <h2 id="clinic-contact-heading" className="clinic-contact-heading">
            Get in Touch &amp;
            <br />
            Book Your <em>Appointment</em>
          </h2>

          <svg
            className="contact-heading-underline"
            viewBox="0 0 320 14"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M3 10.5C94 3.2 214 2.2 316 8.2"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>

          <p className="clinic-contact-description">
            Have a question or ready to consult? We&apos;re here to help. Reach out to us or book
            your appointment now.
          </p>

          {/* Two-Column Contact Methods + Working Hours */}
          <div className="contact-details-grid">
            {/* Communication Details */}
            <div className="contact-methods-list">
              <a href={telHref} className="contact-method" aria-label={`Call ${phoneDisplay}`}>
                <div className="contact-method-icon" aria-hidden="true">
                  <Phone className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="contact-method-text">
                  <div className="contact-method-label">Call Us</div>
                  <div className="contact-method-value">{phoneDisplay}</div>
                </div>
              </a>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="contact-method"
                aria-label={`Message us on WhatsApp at ${phoneDisplay}`}
              >
                <div className="contact-method-icon" aria-hidden="true">
                  <MessageCircle className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="contact-method-text">
                  <div className="contact-method-label">WhatsApp</div>
                  <div className="contact-method-value">{phoneDisplay}</div>
                </div>
              </a>

              <a href={emailHref} className="contact-method" aria-label={`Email ${emailDisplay}`}>
                <div className="contact-method-icon" aria-hidden="true">
                  <Mail className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="contact-method-text">
                  <div className="contact-method-label">Email Us</div>
                  <div className="contact-method-value">{emailDisplay}</div>
                </div>
              </a>
            </div>

            {/* Clinic Working Hours */}
            <div className="contact-hours-column">
              <div className="contact-hours-header">
                <CalendarClock className="h-4 w-4 text-[#7952A3] shrink-0" aria-hidden="true" />
                <span>Clinic Working Hours</span>
              </div>

              <div className="contact-hours-list">
                <div className="contact-hours-row">
                  <span className="contact-hours-day">Monday – Saturday</span>
                  <span className="contact-hours-time">{monSatLabel}</span>
                </div>
                <div className="contact-hours-row">
                  <span className="contact-hours-day">Sunday</span>
                  <span className="contact-hours-time">{sundayLabel}</span>
                </div>
              </div>
            </div>
          </div>

          <Link to="/book" className="contact-appointment-button">
            <CalendarCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Book an Appointment</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        {/* Right 50%: Asymmetric Masked Clinic Photograph + Floating Location Card */}
        <div className="clinic-contact-visual">
          <div className="clinic-reception-stage">
            <div className="clinic-reception-image-wrap">
              <img
                src={clinicReceptionImg}
                alt={`${clinicName} curved ivory reception and waiting hall`}
                loading="lazy"
                decoding="async"
                className="clinic-reception-image"
              />

              {/* Perspective-aligned DermCare emblem integrated onto the sunlit wall */}
              <div className="clinic-wall-brand" aria-hidden="true">
                <ContactWallEmblem className="clinic-wall-brand-emblem" />
                <div className="clinic-wall-brand-title">{brandPrimary}</div>
                <div className="clinic-wall-brand-sub">{brandSecondary}</div>
              </div>
            </div>

            {/* Layer 4: Aqua-mint & teal organic mask boundary strokes */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="clinic-reception-outlines"
              aria-hidden="true"
            >
              <path
                d="M42,0 C20,3 3,19 2,39 C-1,60 13,78 34,89 C56,100 82,98 100,88"
                fill="none"
                stroke="#CDB7E8"
                strokeWidth="0.48"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M39,-1 C17,2 0,18 -1,39 C-3,62 11,80 32,91"
                fill="none"
                stroke="rgba(161, 122, 205, 0.55)"
                strokeWidth="0.65"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {/* Layer 6: Floating 3D Clinic Location Card */}
            <div className="clinic-location-card">
              {/* Left 40%: Minimal Ivory & Muted-Mint Vector Map Preview */}
              <div className="clinic-map-preview" aria-hidden="true">
                <svg viewBox="0 0 200 156" className="clinic-map-svg">
                  <rect width="200" height="156" fill="#F5F0FC" />
                  {/* Muted mint-sage park/block regions */}
                  <path d="M0 0 H82 V58 H0 Z" fill="#EDE4F7" />
                  <path d="M126 92 H200 V156 H112 Z" fill="#EDE4F7" />
                  <path d="M12 96 H72 V146 H12 Z" fill="#EDE4F7" rx="8" />
                  {/* Cool ivory road network */}
                  <path d="M0 64 L200 48" stroke="#FFFFFF" strokeWidth="9" strokeLinecap="round" />
                  <path d="M0 118 L200 104" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
                  <path d="M88 0 L98 156" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />
                  <path d="M148 0 L138 156" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
                  {/* Road hairlines */}
                  <path d="M0 64 L200 48" stroke="#DCCDEB" strokeWidth="1" />
                  <path d="M88 0 L98 156" stroke="#DCCDEB" strokeWidth="1" />
                  {/* Teal Pin Halo & Marker */}
                  <circle cx="94" cy="58" r="18" fill="rgba(121, 82, 163, 0.16)" />
                  <circle cx="94" cy="58" r="10" fill="rgba(121, 82, 163, 0.24)" />
                  <path
                    d="M94 34 C84 34 77 41.5 77 50.5 C77 61.5 94 76 94 76 C94 76 111 61.5 111 50.5 C111 41.5 104 34 94 34 Z"
                    fill="#602A91"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <circle cx="94" cy="50" r="5" fill="#FCFAFF" />
                  {clinic?.city && (
                    <text
                      x="104"
                      y="138"
                      fill="#51475E"
                      style={{
                        fontFamily: '"Plus Jakarta Sans", sans-serif',
                        fontSize: '9px',
                        fontWeight: 600,
                      }}
                    >
                      {clinic.city}
                    </text>
                  )}
                </svg>
              </div>

              {/* Right 60%: Verified Clinic Address & External Map Link */}
              <div className="clinic-location-info">
                <h3 className="clinic-location-title">
                  <MapPin className="h-4 w-4 text-[#7952A3] shrink-0" aria-hidden="true" />
                  <span>Our Clinic Location</span>
                </h3>
                <p className="clinic-location-address">{fullAddress}</p>
                <a
                  href={mapSearchHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="clinic-map-btn"
                  aria-label={`View ${clinicName} at ${fullAddress} on Google Maps`}
                >
                  <span>View on Map</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
