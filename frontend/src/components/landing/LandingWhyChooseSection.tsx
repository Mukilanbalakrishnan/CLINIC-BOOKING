import { useId } from 'react';
import {
  CalendarClock,
  Clock,
  Layers,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Zap,
} from 'lucide-react';
import treatmentImage from '../../assets/clinic/why-choose-treatment.webp';
import '../../styles/landing-why-choose.css';

const ORGANIC_LEAF_CLIP_PATH =
  'M 65 365 C 10 285, 25 150, 100 75 C 170 5, 280 0, 340 65 C 415 140, 405 245, 335 320 C 260 395, 145 440, 65 365 Z';

const LEFT_FEATURES = [
  {
    icon: Stethoscope,
    title: 'Experienced Dermatologists',
    description: 'Specialized care for all skin and hair concerns.',
  },
  {
    icon: Layers,
    title: 'Advanced Treatments',
    description: 'Modern, safe and evidence-based solutions.',
  },
  {
    icon: CalendarClock,
    title: 'Easy Appointment',
    description: 'Book online in minutes without fixed time slots.',
  },
] as const;

const RIGHT_FEATURES = [
  {
    icon: Zap,
    title: 'Smart Token Queue',
    description: 'A smoother visit with dynamic consultation flow.',
  },
  {
    icon: Clock,
    title: 'Real-time Updates',
    description: 'Track your token and estimated waiting time live.',
  },
  {
    icon: ShieldCheck,
    title: 'Patient Privacy',
    description: 'Your medical information is secure and confidential.',
  },
] as const;

export function LandingWhyChooseSection() {
  const uid = useId().replace(/:/g, '');
  const clipId = `why-choose-clip-${uid}`;
  const emeraldGradId = `why-emerald-grad-${uid}`;
  const cornerGradId = `why-corner-grad-${uid}`;

  return (
    <section
      id="why-choose"
      className="why-choose-section"
      aria-labelledby="why-choose-heading"
    >
      {/* Subtle mint background curves and ivory bottom waves */}
      <svg
        className="why-bg-waves"
        viewBox="0 0 1440 820"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M 1080 0 C 1180 180, 1280 280, 1440 360 L 1440 0 Z"
          fill="rgba(205, 183, 232, 0.28)"
        />
        <path
          d="M 0 740 C 320 675, 580 790, 920 710 C 1160 655, 1320 670, 1440 725 L 1440 820 L 0 820 Z"
          fill="rgba(255, 255, 255, 0.56)"
        />
        <path
          d="M 480 820 C 760 735, 1060 770, 1440 690 L 1440 820 Z"
          fill="rgba(229, 216, 245, 0.48)"
        />
      </svg>

      {/* Bottom-left layered purple organic corner wave */}
      <svg
        className="why-corner-wave why-corner-wave--bottom-left"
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
          d="M0 10 C86 52 114 148 242 198 C306 224 352 234 400 250 H0 Z"
          fill="#382052"
        />
        <path
          d="M0 42 C78 90 108 182 266 232 L400 250 H0 Z"
          fill={`url(#${cornerGradId})`}
          opacity="0.9"
        />
        <path
          d="M0 24 C86 72 114 166 278 224"
          stroke="#CDB7E8"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>

      {/* Upper-right soft purple veil curve */}
      <svg
        className="why-corner-wave why-corner-wave--top-right"
        viewBox="0 0 320 210"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M110 0 C168 58 224 94 320 120 V0 H110 Z"
          fill="rgba(96, 42, 145, 0.14)"
        />
        <path
          d="M128 0 C184 62 238 96 320 116"
          stroke="rgba(205, 183, 232, 0.65)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>

      <div className="why-choose-inner">
        {/* Centered Header Group */}
        <header className="why-choose-header">
          <div className="why-eyebrow">
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Why Choose Us</span>
          </div>
          <h2 id="why-choose-heading" className="why-choose-title">
            The DermCare Advantage
          </h2>
          <p className="why-choose-subtitle">
            Expert care, modern technology and a patient-first approach for healthier, happier
            skin.
          </p>
        </header>

        {/* Three-Column Desktop Composition */}
        <div className="why-choose-grid">
          {/* Left Column: 3 Feature Cards */}
          <div className="why-feature-column why-feature-column--left">
            {LEFT_FEATURES.map(({ icon: Icon, title, description }) => (
              <article key={title} className="why-feature-card">
                <div className="why-feature-icon" aria-hidden="true">
                  <Icon />
                </div>
                <div className="why-feature-content">
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>

          {/* Center Column: Organic Clipped Clinic Room + Layered Botanicals */}
          <div className="why-central-visual">
            <svg
              viewBox="0 0 420 460"
              className="why-central-svg"
              role="img"
              aria-label="Modern DermCare dermatology treatment suite with sculpted wall leaf emblem"
            >
              <defs>
                <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
                  <path d={ORGANIC_LEAF_CLIP_PATH} />
                </clipPath>
                <linearGradient id={emeraldGradId} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#8E35B5" stopOpacity="0.88" />
                  <stop offset="100%" stopColor="#382052" stopOpacity="0.96" />
                </linearGradient>
              </defs>

              {/* Layered purple organic silhouette behind right boundary */}
              <path
                d="M 275 34 C 365 55, 424 155, 405 268 C 386 374, 286 436, 178 418 C 254 396, 336 332, 360 228 C 382 134, 342 62, 275 34 Z"
                fill={`url(#${emeraldGradId})`}
              />

              {/* Delicate lavender outer contour arcs */}
              <path
                d="M 88 64 C 166 -8, 294 -12, 358 64 C 428 148, 420 264, 344 342"
                fill="none"
                stroke="#CDB7E8"
                strokeWidth="1.4"
                opacity="0.9"
              />
              <path
                d="M 54 374 C 138 454, 272 414, 348 332"
                fill="none"
                stroke="rgba(205, 183, 232, 0.78)"
                strokeWidth="1.3"
              />

              {/* Asymmetric leaf-shaped clinic treatment room photograph */}
              <image
                href={treatmentImage}
                x="0"
                y="0"
                width="420"
                height="460"
                preserveAspectRatio="xMidYMid slice"
                clipPath={`url(#${clipId})`}
              />

              {/* Clean ivory border hugging the organic mask */}
              <path
                d={ORGANIC_LEAF_CLIP_PATH}
                fill="none"
                stroke="#FCFAFF"
                strokeWidth="6.5"
              />

              {/* Sweeping ivory & lavender ribbon crossing the lower foreground and rising right */}
              <path
                d="M 48 345 C 128 408, 254 412, 336 322 C 378 276, 398 220, 396 172 C 406 232, 384 300, 334 352 C 250 438, 124 426, 48 345 Z"
                fill="rgba(252, 250, 255, 0.94)"
              />
              <path
                d="M 52 349 C 132 414, 258 414, 340 326 C 382 280, 400 222, 397 174"
                fill="none"
                stroke="#CDB7E8"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>

          {/* Right Column: 3 Feature Cards */}
          <div className="why-feature-column why-feature-column--right">
            {RIGHT_FEATURES.map(({ icon: Icon, title, description }) => (
              <article key={title} className="why-feature-card">
                <div className="why-feature-icon" aria-hidden="true">
                  <Icon />
                </div>
                <div className="why-feature-content">
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
