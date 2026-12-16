import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { DashboardLayout } from '../dashboard/DashboardLayout';
import { defaultRouteForRole } from '../dashboard/DashboardSidebar';

export { defaultRouteForRole };

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [publicMenuOpen, setPublicMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPublicMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isLanding = location.pathname === '/';
  const isStrictPublicAuthRoute = ['/', '/register'].includes(location.pathname);
  const usePublicTealShell = isStrictPublicAuthRoute || !user;

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (location.pathname === '/login') {
    return <>{children}</>;
  }

  if (!usePublicTealShell && user) {
    return (
      <DashboardLayout user={user} onLogout={handleLogout}>
        {children}
      </DashboardLayout>
    );
  }

  return (
    <div className="min-h-dvh bg-[#FCFAFF] flex flex-col">
      <header className="sticky top-0 z-30 bg-[#FCFAFF]/95 backdrop-blur-xs border-b border-[#DCCDEB]">
        <div className="max-w-[1680px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <Link
            to="/"
            onClick={() => setPublicMenuOpen(false)}
            className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink"
          >
            <div className="h-9 w-9 shrink-0 rounded-xl bg-gradient-to-br from-[#8E35B5] to-[#602A91] text-white flex items-center justify-center font-display font-medium text-sm tracking-tight border border-[#B79ADD]/40">
              DC
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-medium text-[#2D2041] tracking-tight truncate">
                DermCare Clinical
              </div>
              <div className="text-[11px] font-mono uppercase tracking-[0.1em] text-[#80738E] hidden sm:block truncate">
                Dermatology &amp; Queue Suite
              </div>
            </div>
          </Link>

          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#51475E]"
            aria-label="Primary navigation"
          >
            {isLanding ? (
              <>
                <a href="#about" className="hover:text-[#602A91] transition-colors">
                  About
                </a>
                <a href="#specialists" className="hover:text-[#602A91] transition-colors">
                  Specialists
                </a>
                <Link to="/doctors" className="hover:text-[#602A91] transition-colors">
                  Treatments
                </Link>
              </>
            ) : (
              <>
                <Link to="/" className="hover:text-[#602A91] transition-colors">
                  Clinic Home
                </Link>
                <Link to="/doctors" className="hover:text-[#602A91] transition-colors">
                  Specialists
                </Link>
              </>
            )}
            <Link to="/book" className="hover:text-[#602A91] transition-colors">
              Book online
            </Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {user ? (
              <>
                <Link
                  to={defaultRouteForRole(user.role)}
                  className="btn-clinical inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-gradient-to-br from-[#8E35B5] to-[#602A91] rounded-xl hover:brightness-105"
                >
                  <span>Open workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-[#2D2041] bg-white border border-[#E5DDED] rounded-xl hover:bg-[#F5F0FC]"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </>
            ) : isLanding ? (
              <Link
                to="/login"
                className="btn-clinical inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-gradient-to-br from-[#8E35B5] to-[#602A91] rounded-xl hover:brightness-105"
              >
                <span className="hidden min-[350px]:inline">Portal sign in</span>
                <span className="min-[350px]:hidden">Sign in</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            ) : location.pathname === '/login' ? (
              <Link
                to="/register"
                className="btn-clinical inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-gradient-to-br from-[#8E35B5] to-[#602A91] rounded-xl hover:brightness-105"
              >
                <span>Create account</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            ) : (
              <Link
                to="/login"
                className="btn-clinical inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-gradient-to-br from-[#8E35B5] to-[#602A91] rounded-xl hover:brightness-105"
              >
                <span>Sign in</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            )}

            <button
              type="button"
              onClick={() => setPublicMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-1 rounded-xl text-[#602A91] hover:bg-[#F5F0FC] transition-colors"
              aria-expanded={publicMenuOpen}
              aria-controls="public-mobile-nav"
              aria-label="Toggle navigation menu"
            >
              {publicMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {publicMenuOpen && (
          <nav
            id="public-mobile-nav"
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[#DCCDEB] bg-[#FFFFFF] px-4 py-3 space-y-1 shadow-sm"
          >
            {isLanding ? (
              <>
                <a
                  href="#about"
                  onClick={() => setPublicMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-[#2D2041] hover:bg-[#F5F0FC]"
                >
                  <span>About Us</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#7952A3]" />
                </a>
                <a
                  href="#specialists"
                  onClick={() => setPublicMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-[#2D2041] hover:bg-[#F5F0FC]"
                >
                  <span>Specialists</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#7952A3]" />
                </a>
                <Link
                  to="/doctors"
                  onClick={() => setPublicMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-[#2D2041] hover:bg-[#F5F0FC]"
                >
                  <span>Treatments</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#7952A3]" />
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/"
                  onClick={() => setPublicMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-[#2D2041] hover:bg-[#F5F0FC]"
                >
                  <span>Clinic Home</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#7952A3]" />
                </Link>
                <Link
                  to="/doctors"
                  onClick={() => setPublicMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-[#2D2041] hover:bg-[#F5F0FC]"
                >
                  <span>Specialists</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#7952A3]" />
                </Link>
              </>
            )}
            <Link
              to="/book"
              onClick={() => setPublicMenuOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-[#602A91] bg-[#EDE4F7] hover:bg-[#E5D8F5]"
            >
              <span>Book Appointment</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </nav>
        )}
      </header>

      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}
