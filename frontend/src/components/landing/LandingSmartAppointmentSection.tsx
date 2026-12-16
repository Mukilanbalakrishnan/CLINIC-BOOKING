import React, { useId, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BatteryCharging,
  CalendarCheck,
  CalendarDays,
  ChevronRight,
  Clock,
  Menu,
  Signal,
  Ticket,
  Users,
  Wifi,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import clinicInteriorBg from '../../assets/clinic/appointment/clinic-interior.webp';
import '../../styles/landing-appointment.css';

const CLINIC_ARCH_CLIP_PATH =
  'M 48 395 C 8 300, 14 148, 86 68 C 156 -8, 286 -4, 348 76 C 412 160, 412 315, 344 405 C 276 495, 96 490, 48 395 Z';

const BENEFITS = [
  { icon: CalendarCheck, label: 'Online Appointment' },
  { icon: Ticket, label: 'Auto Token Generation' },
  { icon: Wifi, label: 'Live Queue Tracking' },
  { icon: Clock, label: 'Estimated Waiting Time' },
] as const;

const WORKFLOW_STEPS = [
  {
    icon: CalendarCheck,
    title: 'Book Appointment',
    description: 'Select doctor, date and basic details.',
    showConfirmDot: true,
  },
  {
    icon: Ticket,
    title: 'Get Token Automatically',
    description: 'Receive a unique token number instantly.',
    showConfirmDot: false,
  },
  {
    icon: Activity,
    title: 'Track Live Queue',
    description: 'Check the current token and queue status in real time.',
    showConfirmDot: false,
  },
  {
    icon: Clock,
    title: 'Visit at Your Time',
    description: 'Plan your visit using the estimated consultation time.',
    showConfirmDot: false,
  },
] as const;

function PhoneBrandLeafMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 35V12" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path
        d="M20 12C20 7.8 23.6 5 27.5 5C27.5 9.2 24.4 12.2 20 12Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M20 18C15.2 18 11.5 14.7 11.5 10.1C15.8 10.1 19.8 13.4 20 18Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M20 24.5C24.8 24.5 29 21.1 29 16.3C24.5 16.3 20.2 19.7 20 24.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LandingSmartAppointmentSection() {
  const uid = useId().replace(/:/g, '');
  const backdropClipId = `appt-backdrop-${uid}`;
  const cornerGradId = `appt-corner-grad-${uid}`;
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Number((-ny * 3).toFixed(2)),
      y: Number((nx * 3).toFixed(2)),
    });
  };

  const resetTilt = () => setTilt({ x: 0, y: 0 });

  const stageStyle = {
    '--tilt-x': `${tilt.x}deg`,
    '--tilt-y': `${tilt.y}deg`,
  } as React.CSSProperties;

  return (
    <section
      id="smart-appointment"
      className="appointment-section"
      aria-labelledby="smart-appointment-heading"
    >
      {/* Background Sweeping Ivory Waves & Upper-Right Emerald Curve */}
      <svg
        className="appointment-bg-svg"
        viewBox="0 0 1440 820"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M 1100 0 C 1220 140, 1320 220, 1440 280 L 1440 0 Z"
          fill="rgba(205, 183, 232, 0.34)"
        />
        <path
          d="M 0 740 C 310 665, 620 780, 980 695 C 1210 645, 1345 670, 1440 725 L 1440 820 L 0 820 Z"
          fill="rgba(255, 255, 255, 0.56)"
        />
        <path
          d="M 540 820 C 820 735, 1140 770, 1440 695 L 1440 820 Z"
          fill="rgba(229, 216, 245, 0.52)"
        />
      </svg>

      {/* Bottom-left layered teal & aqua corner waves */}
      <svg
        className="appointment-corner-wave appointment-corner-wave--bottom-left"
        viewBox="0 0 400 250"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={cornerGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#382052" />
            <stop offset="100%" stopColor="#7952A3" />
          </linearGradient>
        </defs>
        <path
          d="M0 10 C82 52 114 148 242 200 C306 226 352 236 400 250 H0 Z"
          fill="#382052"
        />
        <path
          d="M0 44 C78 92 108 184 268 234 L400 250 H0 Z"
          fill={`url(#${cornerGradId})`}
          opacity="0.92"
        />
        <path
          d="M0 24 C86 72 114 168 278 225"
          stroke="#CDB7E8"
          strokeWidth="1.45"
          strokeLinecap="round"
        />
      </svg>

      {/* Upper-right teal decorative arc */}
      <svg
        className="appointment-corner-wave appointment-corner-wave--top-right"
        viewBox="0 0 320 200"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M115 0 C170 55 230 92 320 116 V0 H115 Z"
          fill="rgba(96, 42, 145, 0.14)"
        />
        <path
          d="M132 0 C186 58 242 94 320 112"
          stroke="rgba(205, 183, 232, 0.65)"
          strokeWidth="1.2"
        />
      </svg>

      <div className="appointment-inner">
        {/* Right Top: Heading & Description */}
        <header className="appointment-header-block">
          <div className="appointment-eyebrow">
            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Smart Appointment &amp; Token System</span>
          </div>

          <h2 id="smart-appointment-heading" className="appointment-heading">
            Hassle-Free Consultation
            <br />
            with a <em>Smart Token System</em>
          </h2>

          <p className="appointment-description">
            Book your appointment, get an automatic token, track your queue live and know your
            estimated consultation time — all in one place.
          </p>
        </header>

        {/* Left 44%: Cinematic 3D Smartphone + Floating Token Cards + Orbital Golden Ribbon */}
        <div
          className="appointment-visual"
          onPointerMove={handlePointerMove}
          onPointerLeave={resetTilt}
        >
          {/* Layer 1 & 2: Asymmetric Masked Luxury Clinic Interior Backdrop + Gold Contour */}
          <svg
            viewBox="0 0 420 500"
            className="appointment-clinic-backdrop-svg"
            aria-hidden="true"
          >
            <defs>
              <clipPath id={backdropClipId} clipPathUnits="userSpaceOnUse">
                <path d={CLINIC_ARCH_CLIP_PATH} />
              </clipPath>
            </defs>

            <path
              d="M 105 46 C 185 -14, 310 -8, 366 78 C 424 168, 418 320, 350 412"
              fill="none"
              stroke="rgba(205, 183, 232, 0.78)"
              strokeWidth="1.4"
            />
            <image
              href={clinicInteriorBg}
              x="0"
              y="0"
              width="420"
              height="500"
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${backdropClipId})`}
              opacity="0.88"
            />
            <path
              d={CLINIC_ARCH_CLIP_PATH}
              fill="none"
              stroke="#FCFAFF"
              strokeWidth="6"
            />
          </svg>

          {/* Layer 3: Rear Glowing Golden Ribbon Segment Passing Behind Smartphone */}
          <svg
            viewBox="0 0 460 540"
            className="appointment-ribbon-svg appointment-ribbon-svg--rear"
            aria-hidden="true"
          >
            <path
              d="M 38 358 C 125 268, 250 185, 390 228"
              className="appointment-light-ribbon"
              opacity="0.72"
            />
          </svg>

          {/* Layer 4: 3D Metallic Titanium Smartphone Chassis & Real React Screen UI */}
          <div className="phone-stage-outer">
            <div className="phone-stage" style={stageStyle}>
              <div className="phone-shadow" aria-hidden="true" />
              <span className="phone-btn phone-btn--vol-up" aria-hidden="true" />
              <span className="phone-btn phone-btn--vol-down" aria-hidden="true" />
              <span className="phone-btn phone-btn--power" aria-hidden="true" />

              <div className="phone-frame">
                <div className="phone-bezel">
                  <div className="phone-screen">
                    {/* Status Bar */}
                    <div className="phone-statusbar">
                      <span>9:41</span>
                      <div className="phone-dynamic-island" aria-hidden="true" />
                      <div className="inline-flex items-center gap-1">
                        <Signal className="h-2.5 w-2.5" />
                        <Wifi className="h-2.5 w-2.5" />
                        <BatteryCharging className="h-3 w-3" />
                      </div>
                    </div>

                    {/* Miniature DermCare Header */}
                    <div className="phone-app-header">
                      <div className="phone-brand">
                        <PhoneBrandLeafMark className="phone-brand-mark" />
                        <div className="phone-brand-name">
                          DermCare
                          <span className="phone-brand-sub">Clinical</span>
                        </div>
                      </div>
                      <Menu className="h-4 w-4 text-[#602A91]" aria-hidden="true" />
                    </div>

                    {/* Dark teal Hero Card Inside Phone */}
                    <div className="phone-consult-card">
                      <CalendarDays className="h-4 w-4 text-[#CDB7E8]" aria-hidden="true" />
                      <h4>Book Your Consultation</h4>
                      <p>Choose your doctor, date and generate your token instantly.</p>
                      <Link to="/book" className="phone-consult-btn">
                        Book Appointment
                      </Link>
                    </div>

                    {/* Interactive Miniature Navigation Rows */}
                    <nav className="phone-nav-rows" aria-label="App quick previews">
                      <Link to="/my-appointments" className="phone-nav-row">
                        <span className="phone-nav-row-left">
                          <Ticket className="h-3.5 w-3.5 text-[#7952A3]" />
                          <span>My Token</span>
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-[#80738E]" />
                      </Link>

                      <Link to="/my-appointments" className="phone-nav-row">
                        <span className="phone-nav-row-left">
                          <Activity className="h-3.5 w-3.5 text-[#7952A3]" />
                          <span>Live Queue</span>
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-[#80738E]" />
                      </Link>

                      <Link to="/my-appointments" className="phone-nav-row">
                        <span className="phone-nav-row-left">
                          <Clock className="h-3.5 w-3.5 text-[#7952A3]" />
                          <span>Appointment History</span>
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-[#80738E]" />
                      </Link>
                    </nav>
                  </div>
                </div>
              </div>
            </div>

            {/* Layer 6: Floating 3D Token Card (Illustrative Sample Queue View) */}
            <div className="floating-token-card" aria-label="Sample token card T-014">
              {/* Mint-aqua decorative light rays above token card */}
              <svg
                viewBox="0 0 48 40"
                className="token-rays-svg"
                aria-hidden="true"
              >
                <path d="M10 34 L16 14" stroke="#8E35B5" strokeWidth="1.6" strokeLinecap="round" />
                <path d="M22 32 L32 8" stroke="#CDB7E8" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M30 35 L44 22" stroke="#8E35B5" strokeWidth="1.5" strokeLinecap="round" />
              </svg>

              <div className="floating-token-head">
                <CalendarDays className="h-3 w-3 shrink-0" />
                <span>Your Token</span>
              </div>
              <div className="token-number">T-014</div>
              <div className="token-est-pill">Estimated Time</div>
              <div className="token-est-time">
                <Clock className="h-3 w-3 text-[#7952A3] shrink-0" />
                <span>10:45 AM</span>
              </div>
              <div className="token-sample-note">Sample live queue estimate</div>
            </div>

            {/* Layer 7: Floating Now Serving Card */}
            <div className="now-serving-card" aria-label="Sample now serving card T-010">
              <Users className="h-5 w-5 text-[#CDB7E8] shrink-0" aria-hidden="true" />
              <div>
                <div className="now-serving-label">
                  <span>Now Serving</span>
                  <span className="now-serving-dot" aria-hidden="true" />
                </div>
                <div className="now-serving-token">T-010</div>
              </div>
            </div>
          </div>

          {/* Layer 5: Front Glowing Golden 3D Ribbon Sweeping Across Phone Base Toward Token Card */}
          <svg
            viewBox="0 0 460 540"
            className="appointment-ribbon-svg appointment-ribbon-svg--front"
            aria-hidden="true"
          >
            <path
              d="M 28 364 C 60 448, 220 492, 336 392 C 378 354, 405 292, 396 232"
              className="appointment-light-ribbon"
            />
            <path
              d="M 28 364 C 60 448, 220 492, 336 392 C 378 354, 405 292, 396 232"
              className="appointment-light-ribbon--core"
            />
          </svg>
        </div>

        {/* Right Middle: Four Horizontal Benefits */}
        <div className="appointment-benefits-block">
          <div className="appointment-benefits-grid">
            {BENEFITS.map(({ icon: Icon, label }) => (
              <div key={label} className="appointment-benefit">
                <Icon aria-hidden="true" />
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right Bottom: How It Works + 4-Step Workflow Sequence */}
        <div className="appointment-workflow-block">
          <div className="how-it-works-bar">
            <span className="how-it-works-line" aria-hidden="true" />
            <span className="how-it-works-pill">How It Works</span>
            <span className="how-it-works-line" aria-hidden="true" />
          </div>

          <div className="appointment-steps">
            {WORKFLOW_STEPS.map(({ icon: Icon, title, description, showConfirmDot }, idx) => (
              <article key={title} className="appointment-step">
                <div className="appointment-step-icon-wrap" aria-hidden="true">
                  <Icon className="appointment-step-icon" />
                  {showConfirmDot && <span className="appointment-step-confirm-dot" />}
                </div>
                <h3>{title}</h3>
                <p>{description}</p>

                {idx < WORKFLOW_STEPS.length - 1 && (
                  <span className="appointment-step-arrow" aria-hidden="true">
                    <ArrowRight className="h-3 w-3" />
                  </span>
                )}
              </article>
            ))}
          </div>
        </div>

        {/* Primary Appointment CTA */}
        <div className="appointment-cta-wrap">
          <Link to="/book" className="appointment-cta">
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Book Your Appointment Now</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
