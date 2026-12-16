import React, { useId, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import clinicInteriorBg from '../../assets/clinic/doctors/clinic-interior.webp';
import '../../styles/landing-doctors.css';
import type { Doctor, DoctorAvailabilityStatus } from '../../types';
import { LoadingState } from '../ui/Feedback';

interface LandingDoctorsSectionProps {
  doctors: Doctor[];
  isLoading?: boolean;
}

type CardPosition = 'left' | 'active' | 'right' | 'offstage';

function getCardPosition(index: number, activeIndex: number, total: number): CardPosition {
  if (total <= 1) return 'active';
  if (total === 2) return index === activeIndex ? 'active' : 'right';
  const diff = (index - activeIndex + total) % total;
  if (diff === 0) return 'active';
  if (diff === total - 1) return 'left';
  if (diff === 1) return 'right';
  return 'offstage';
}

function getAvailabilityMeta(status: DoctorAvailabilityStatus, isAvailable: boolean) {
  if (isAvailable && status === 'AVAILABLE') {
    return { label: 'Available Today', className: 'doctor-status-pill--available' };
  }
  if (status === 'PAUSED' || status === 'ON_BREAK') {
    return { label: 'On Short Break', className: 'doctor-status-pill--paused' };
  }
  return { label: 'Unavailable', className: 'doctor-status-pill--offline' };
}

function ClinicalSilhouettePortrait({
  initials,
  isActive,
}: {
  initials: string;
  isActive: boolean;
}) {
  return (
    <div
      className="doctor-portrait flex items-end justify-center select-none"
      aria-hidden="true"
    >
      <svg viewBox="0 0 220 260" className="w-[82%] h-[92%] overflow-visible">
        <defs>
          <linearGradient id={`coat-${initials}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#F5F0FC" />
          </linearGradient>
        </defs>
        {/* Subtle clinical head silhouette */}
        <circle
          cx="110"
          cy="76"
          r="34"
          fill={isActive ? '#EDE4F7' : '#EDE4F7'}
          stroke="#602A91"
          strokeWidth="2.2"
        />
        <text
          x="110"
          y="85"
          textAnchor="middle"
          fill="#382052"
          style={{
            fontFamily: '"Cormorant Garamond", Georgia, serif',
            fontSize: '26px',
            fontWeight: 700,
          }}
        >
          {initials}
        </text>
        {/* Lab coat & teal collar silhouette */}
        <path
          d="M36 254 C38 178, 66 138, 110 138 C154 138, 182 178, 184 254 Z"
          fill={`url(#coat-${initials})`}
          stroke="#602A91"
          strokeWidth="2"
        />
        <path d="M90 140 L110 198 L130 140 Z" fill="#7952A3" opacity="0.88" />
        {/* Stethoscope drape */}
        <path
          d="M78 144 C70 185, 84 214, 110 214 C136 214, 150 185, 142 144"
          fill="none"
          stroke="#382052"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="110" cy="222" r="7" fill="#CDB7E8" stroke="#382052" strokeWidth="2" />
      </svg>
    </div>
  );
}

export function LandingDoctorsSection({ doctors, isLoading }: LandingDoctorsSectionProps) {
  const uid = useId().replace(/:/g, '');
  const panelGradId = `doctorPanel-${uid}`;
  const touchStartXRef = useRef<number | null>(null);
  const [selectedOffset, setSelectedOffset] = useState<number | null>(null);
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const total = doctors.length;
  const defaultIndex = total >= 3 ? 1 : 0;
  const activeIndex =
    total === 0 ? 0 : (((selectedOffset ?? defaultIndex) % total) + total) % total;

  const goPrev = () => {
    if (total <= 1) return;
    setSelectedOffset((activeIndex - 1 + total) % total);
  };

  const goNext = () => {
    if (total <= 1) return;
    setSelectedOffset((activeIndex + 1) % total);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) > 36) {
      if (delta > 0) goPrev();
      else goNext();
    }
  };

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

  return (
    <section
      id="specialists"
      className="doctors-showcase-section"
      aria-labelledby="our-doctors-heading"
    >
      {/* Layer 0 & 1: Luxury Dermatology Clinic Background & Ambient Veil */}
      <img
        src={clinicInteriorBg}
        alt=""
        loading="lazy"
        decoding="async"
        className="doctors-bg-photo"
        aria-hidden="true"
      />
      <div className="doctors-bg-ambient" aria-hidden="true" />

      {/* Layer 2: Organic Dark Emerald Introduction Panel */}
      <div className="doctors-intro-panel-wrap" aria-hidden="true">
        <svg
          viewBox="0 0 420 650"
          preserveAspectRatio="none"
          className="doctors-intro-shape"
        >
          <defs>
            <linearGradient id={panelGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#281D3B" />
              <stop offset="55%" stopColor="#602A91" />
              <stop offset="100%" stopColor="#7952A3" />
            </linearGradient>
          </defs>
          <path
            d="M0 0 H280 C420 0 450 160 365 280 C280 390 185 470 250 565 C285 615 330 640 390 650 H0 Z"
            fill={`url(#${panelGradId})`}
          />
          {/* Subtle internal light arc & aqua-mint edge highlight */}
          <path
            d="M0 110 C120 95 250 155 310 265 C250 385 170 465 235 565"
            fill="none"
            stroke="rgba(205, 183, 232, 0.16)"
            strokeWidth="28"
          />
          <path
            d="M278 0 C418 2 448 162 363 280 C278 390 183 470 248 565 C283 614 328 639 388 649"
            fill="none"
            stroke="#CDB7E8"
            strokeWidth="1.6"
            opacity="0.78"
          />
        </svg>
      </div>

      {/* Layer 3: Sweeping Ivory Curved Platform Beneath Cards */}
      <svg
        viewBox="0 0 1440 220"
        preserveAspectRatio="none"
        className="doctors-ivory-platform"
        aria-hidden="true"
      >
        <path
          d="M 140 220 C 380 120, 740 70, 1140 125 C 1280 145, 1380 165, 1440 190 L 1440 220 Z"
          fill="rgba(245, 240, 252, 0.88)"
        />
        <path
          d="M 280 220 C 520 145, 860 115, 1240 158 C 1340 170, 1400 185, 1440 202 L 1440 220 Z"
          fill="#FCFAFF"
        />
      </svg>

      <div className="doctors-stage-inner">
        {/* Left 28%: Introduction Content */}
        <div className="doctors-intro-content">
          <div className="doctors-eyebrow">
            <span>Our Expert Doctors</span>
            <span className="doctors-eyebrow-line" aria-hidden="true" />
          </div>

          <h2 id="our-doctors-heading" className="doctors-heading">
            Meet Our
            <br />
            Specialized
            <em>Dermatologists</em>
          </h2>

          <p className="doctors-intro-copy">
            A team of experienced skin and hair specialists dedicated to providing personalized and
            advanced care.
          </p>

          <div className="doctors-trust-list">
            <div className="doctors-trust-item">
              <div className="doctors-trust-icon" aria-hidden="true">
                <ShieldCheck />
              </div>
              <span>Certified Dermatologists</span>
            </div>

            <div className="doctors-trust-item">
              <div className="doctors-trust-icon" aria-hidden="true">
                <UsersRound />
              </div>
              <span>Years of Clinical Experience</span>
            </div>

            <div className="doctors-trust-item">
              <div className="doctors-trust-icon" aria-hidden="true">
                <BadgeCheck />
              </div>
              <span>Patient-Centric Approach</span>
            </div>
          </div>
        </div>

        {/* Right 72%: Three-Dimensional Doctor Carousel */}
        <div className="doctors-carousel-wrap">
          {isLoading ? (
            <LoadingState label="Loading specialists..." />
          ) : total === 0 ? (
            <div className="bg-white/90 border border-stone-200 rounded-2xl p-6 text-sm text-slate-600">
              Specialist directory will appear here once configured.
            </div>
          ) : (
            <>
              <div
                className="doctors-carousel"
                tabIndex={0}
                role="region"
                aria-roledescription="carousel"
                aria-label="Our Expert Dermatologists"
                onKeyDown={handleKeyDown}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onPointerMove={handlePointerMove}
                onPointerLeave={resetTilt}
              >
                <div className="doctors-track">
                  {doctors.map((doc, idx) => {
                    const position = getCardPosition(idx, activeIndex, total);
                    const isActive = position === 'active';
                    const initials = doc.full_name
                      .replace(/^Dr\.\s*/i, '')
                      .split(' ')
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join('');
                    const availability = getAvailabilityMeta(
                      doc.availability_status,
                      doc.is_available_for_consultation
                    );
                    const isSenior = Boolean(
                      doc.bio && /\b(senior|chief|lead|head)\b/i.test(doc.bio)
                    );
                    const cardStyle = isActive
                      ? ({
                          '--tilt-x': `${tilt.x}deg`,
                          '--tilt-y': `${tilt.y}deg`,
                        } as React.CSSProperties)
                      : undefined;

                    return (
                      <article
                        key={doc.id}
                        data-position={position}
                        style={cardStyle}
                        className="doctor-card"
                        aria-hidden={position === 'offstage'}
                        onClick={() => {
                          if (!isActive && position !== 'offstage') {
                            setSelectedOffset(idx);
                          }
                        }}
                      >
                        <div className="doctor-portrait-area">
                          <div className="doctor-portrait-backdrop" />

                          {isActive && isSenior && (
                            <span className="doctor-senior-badge">
                              <Award className="h-3 w-3 shrink-0" />
                              Senior Consultant
                            </span>
                          )}

                          {doc.profile_image_url ? (
                            <img
                              src={doc.profile_image_url}
                              alt={`${doc.full_name}, ${doc.specialization}`}
                              loading="lazy"
                              decoding="async"
                              className="doctor-portrait"
                            />
                          ) : (
                            <ClinicalSilhouettePortrait initials={initials} isActive={isActive} />
                          )}
                        </div>

                        <div className="doctor-info">
                          <svg
                            viewBox="0 0 320 20"
                            preserveAspectRatio="none"
                            className="doctor-info-wave"
                            aria-hidden="true"
                          >
                            <path
                              d="M0 20 Q 160 -2 320 20 Z"
                              fill={isActive ? '#ffffff' : '#FFFFFF'}
                            />
                          </svg>

                          <h3 className="doctor-name">{doc.full_name}</h3>
                          <p className="doctor-qual" title={doc.qualification}>
                            {doc.qualification}
                          </p>
                          <p className="doctor-spec" title={doc.specialization}>
                            {doc.specialization}
                          </p>

                          <div className="doctor-divider" />

                          <div className="doctor-metrics-row">
                            <div>
                              <div className="doctor-metric-label">Avg Duration</div>
                              <div className="doctor-metric-val">
                                {doc.default_consultation_duration_minutes} min
                              </div>
                            </div>
                            <div>
                              <div className="doctor-metric-label">Consultation</div>
                              <div className="doctor-metric-val">
                                ₹{Number(doc.consultation_fee || 800).toLocaleString('en-IN')}
                              </div>
                            </div>
                          </div>

                          <div className="doctor-footer-row">
                            <span className={`doctor-status-pill ${availability.className}`}>
                              <span className="doctor-status-dot" />
                              {availability.label}
                            </span>

                            <Link
                              to={`/book?doctorId=${doc.id}`}
                              className="doctor-book-btn"
                              aria-label={`Book appointment with ${doc.full_name}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <ArrowRight className="h-4 w-4" />
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>

              {/* Carousel Navigation Dots & Prev/Next Controls */}
              {total > 1 && (
                <div className="doctors-carousel-controls" role="group" aria-label="Carousel navigation">
                  <button
                    type="button"
                    onClick={goPrev}
                    className="doctors-nav-arrow"
                    aria-label="Previous doctor"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <div className="doctors-pagination-dots">
                    {doctors.map((doc, idx) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setSelectedOffset(idx)}
                        className="doctors-dot"
                        aria-current={idx === activeIndex ? 'true' : undefined}
                        aria-label={`View ${doc.full_name}`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={goNext}
                    className="doctors-nav-arrow"
                    aria-label="Next doctor"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
