import { useId } from 'react';
import { ArrowRight, Heart, Leaf, Sparkles, Stethoscope } from 'lucide-react';
import { Link } from 'react-router-dom';
import loungeImage from '../../assets/clinic/about-lounge.webp';
import receptionImage from '../../assets/clinic/about-reception.webp';
import treatmentImage from '../../assets/clinic/about-treatment.webp';
import '../../styles/landing-about.css';
import type { Clinic } from '../../types';

interface LandingAboutSectionProps {
  clinic?: Clinic;
}

const MAIN_PEBBLE_PATH =
  'M 42 185 C 95 62, 232 8, 372 22 C 510 36, 586 128, 566 268 C 548 395, 446 530, 304 568 C 174 602, 72 534, 28 432 C -12 340, -6 268, 42 185 Z';

const LOUNGE_ORGANIC_PATH =
  'M 22 140 C 18 76, 68 20, 142 10 C 216 0, 294 26, 306 94 C 316 154, 272 214, 198 228 C 122 242, 28 208, 22 140 Z';

const TREATMENT_ORGANIC_PATH =
  'M 12 102 C 6 52, 46 14, 102 10 C 160 6, 206 38, 208 88 C 210 138, 166 172, 106 174 C 48 176, 16 146, 12 102 Z';

export function LandingAboutSection({ clinic }: LandingAboutSectionProps) {
  const uid = useId().replace(/:/g, '');
  const receptionClipId = `about-reception-clip-${uid}`;
  const loungeClipId = `about-lounge-clip-${uid}`;
  const treatmentClipId = `about-treatment-clip-${uid}`;

  const brandWords = (clinic?.name || 'DermCare Clinical').trim().split(/\s+/);
  const brandPrimary = brandWords[0] || 'DermCare';
  const brandSecondary =
    brandWords.length > 1
      ? brandWords[1] === 'Skin'
        ? 'Clinical'
        : brandWords.slice(1, 3).join(' ')
      : 'Clinical';

  return (
    <section id="about" className="clinic-about" aria-labelledby="about-heading">
      {/* Subtle translucent ivory background curves */}
      <svg
        className="about-bg-waves"
        viewBox="0 0 1440 820"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M 650 820 C 780 650, 960 690, 1140 615 C 1265 562, 1365 570, 1440 615 L 1440 820 Z"
          fill="rgba(255, 255, 255, 0.56)"
        />
        <path
          d="M 790 820 C 920 715, 1120 745, 1275 675 C 1350 642, 1405 645, 1440 668 L 1440 820 Z"
          fill="rgba(229, 216, 245, 0.52)"
        />
      </svg>

      {/* Bottom-left purple & lavender layered corner wave */}
      <svg
        className="about-corner-wave about-corner-wave--bottom-left"
        viewBox="0 0 400 250"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`blGrad-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#382052" />
            <stop offset="100%" stopColor="#7952A3" />
          </linearGradient>
        </defs>
        <path
          d="M0 0 C80 40 100 140 230 195 C300 225 350 235 400 250 H0 Z"
          fill="#382052"
        />
        <path
          d="M0 30 C80 80 100 175 260 230 L400 250 H0 Z"
          fill={`url(#blGrad-${uid})`}
          opacity="0.92"
        />
        <path
          d="M0 78 C64 128 118 202 288 250 H0 Z"
          fill="rgba(161, 122, 205, 0.36)"
        />
        <path
          d="M0 18 C82 64 106 160 268 220"
          stroke="#CDB7E8"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M0 54 C74 104 114 188 320 245"
          stroke="rgba(205, 183, 232, 0.58)"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </svg>

      {/* Upper-right purple & lavender layered corner wave */}
      <svg
        className="about-corner-wave about-corner-wave--top-right"
        viewBox="0 0 320 210"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`trGrad-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7952A3" />
            <stop offset="100%" stopColor="#382052" />
          </linearGradient>
        </defs>
        <path
          d="M95 0 C150 58 212 96 320 128 V0 H95 Z"
          fill="#602A91"
          opacity="0.9"
        />
        <path
          d="M145 0 C190 46 242 82 320 102 V0 H145 Z"
          fill={`url(#trGrad-${uid})`}
          opacity="0.72"
        />
        <path
          d="M112 0 C168 62 228 96 320 118"
          stroke="#CDB7E8"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      </svg>

      <div className="clinic-about-inner">
        {/* Left 49%: Organic Clinic Interior Image Collage */}
        <div className="about-image-collage">
          {/* Main Organic Clipped Reception Photograph + Reception Wall Emblem Overlay */}
          <svg
            viewBox="0 0 600 600"
            className="about-main-image-svg"
            role="img"
            aria-label="DermCare Clinical ivory marble reception hall with golden ring chandeliers"
          >
            <defs>
              <clipPath id={receptionClipId} clipPathUnits="userSpaceOnUse">
                <path d={MAIN_PEBBLE_PATH} />
              </clipPath>
            </defs>

            {/* Outer delicate lavender architectural halo curves */}
            <path
              d="M 28 180 C 82 52, 224 -6, 376 8 C 522 22, 602 122, 578 274"
              fill="none"
              stroke="rgba(205, 183, 232, 0.85)"
              strokeWidth="1.35"
            />
            <path
              d="M 192 586 C 95 568, 28 492, 4 388"
              fill="none"
              stroke="rgba(205, 183, 232, 0.85)"
              strokeWidth="1.4"
            />

            <g clipPath={`url(#${receptionClipId})`}>
              <image
                href={receptionImage}
                x="0"
                y="0"
                width="600"
                height="600"
                preserveAspectRatio="xMidYMid slice"
              />

              {/* Existing DermCare Clinical botanical logo overlay on the blank cream reception wall */}
              <g transform="translate(274, 232)" opacity="0.9">
                <g transform="translate(-22, -28) scale(1.1)" stroke="#602A91" fill="none">
                  <path d="M20 35V12" strokeWidth="1.8" strokeLinecap="round" />
                  <path
                    d="M20 12C20 7.8 23.6 5 27.5 5C27.5 9.2 24.4 12.2 20 12Z"
                    fill="rgba(96, 42, 145, 0.16)"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M20 17.5C15.2 17.5 11.5 14.2 11.5 9.6C15.8 9.6 19.8 12.9 20 17.5Z"
                    fill="rgba(96, 42, 145, 0.16)"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M20 23.5C24.8 23.5 29 20.1 29 15.3C24.5 15.3 20.2 18.7 20 23.5Z"
                    fill="rgba(96, 42, 145, 0.16)"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M20 29C14.7 29 10.5 25.4 10.5 20.5C15.2 20.5 19.7 24.1 20 29Z"
                    fill="rgba(96, 42, 145, 0.16)"
                    strokeWidth="1.5"
                  />
                </g>
                <text
                  x="0"
                  y="32"
                  textAnchor="middle"
                  fill="#2D2041"
                  style={{
                    fontFamily: '"Cormorant Garamond", Georgia, serif',
                    fontSize: '21px',
                    fontWeight: 600,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {brandPrimary}
                </text>
                <text
                  x="0"
                  y="49"
                  textAnchor="middle"
                  fill="#7952A3"
                  style={{
                    fontFamily: '"Cormorant Garamond", Georgia, serif',
                    fontSize: '15px',
                    fontWeight: 500,
                  }}
                >
                  {brandSecondary}
                </text>
              </g>
            </g>

            {/* Crisp ivory edge border around main reception silhouette */}
            <path
              d={MAIN_PEBBLE_PATH}
              fill="none"
              stroke="#FCFAFF"
              strokeWidth="7"
            />
          </svg>

          {/* Medium Organic Clipped Waiting Lounge Photograph (lower-right) */}
          <svg
            viewBox="0 0 320 240"
            className="about-lounge-svg"
            role="img"
            aria-label="Luxury dermatology waiting lounge with curved ivory sofa and indoor palms"
          >
            <defs>
              <clipPath id={loungeClipId} clipPathUnits="userSpaceOnUse">
                <path d={LOUNGE_ORGANIC_PATH} />
              </clipPath>
            </defs>
            <image
              href={loungeImage}
              x="0"
              y="0"
              width="320"
              height="240"
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${loungeClipId})`}
            />
            <path
              d={LOUNGE_ORGANIC_PATH}
              fill="none"
              stroke="#FCFAFF"
              strokeWidth="7"
            />
            <path
              d="M 285 26 C 322 68, 318 148, 256 208"
              fill="none"
              stroke="rgba(205, 183, 232, 0.65)"
              strokeWidth="1.25"
            />
          </svg>

          {/* Small Organic Clipped Treatment Room Photograph (lower-center overlap) */}
          <svg
            viewBox="0 0 220 185"
            className="about-treatment-svg"
            role="img"
            aria-label="Dermatology treatment suite with cream bed and laser skin console"
          >
            <defs>
              <clipPath id={treatmentClipId} clipPathUnits="userSpaceOnUse">
                <path d={TREATMENT_ORGANIC_PATH} />
              </clipPath>
            </defs>
            <image
              href={treatmentImage}
              x="0"
              y="0"
              width="220"
              height="185"
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${treatmentClipId})`}
            />
            <path
              d={TREATMENT_ORGANIC_PATH}
              fill="none"
              stroke="#FCFAFF"
              strokeWidth="7"
            />
          </svg>
        </div>

        {/* Right 51%: About Us Storytelling & Three Clinical Pillars */}
        <div className="clinic-about-content">
          <div className="about-eyebrow">
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>About Us</span>
          </div>

          <h2 id="about-heading" className="clinic-about-title">
            Advanced Dermatology
            <br />
            Care, <em>Focused on You.</em>
          </h2>

          <p className="clinic-about-description">
            {brandPrimary} {brandSecondary} is a modern skin and hair clinic dedicated to providing
            expert, personalized dermatological care with advanced treatments and a patient-first
            approach.
          </p>

          <div className="clinic-about-features">
            <div className="clinic-about-feature">
              <Stethoscope aria-hidden="true" />
              <div>
                <h3>Expert Care</h3>
                <p>Experienced dermatologists for all skin &amp; hair concerns</p>
              </div>
            </div>

            <div className="clinic-about-feature">
              <Leaf aria-hidden="true" />
              <div>
                <h3>Advanced Treatments</h3>
                <p>Modern, safe and evidence-based solutions</p>
              </div>
            </div>

            <div className="clinic-about-feature">
              <Heart aria-hidden="true" />
              <div>
                <h3>Personalized Care</h3>
                <p>Treatment plans tailored to your unique needs</p>
              </div>
            </div>
          </div>

          <Link to="/doctors" className="clinic-about-cta">
            <span>Know More About Us</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
