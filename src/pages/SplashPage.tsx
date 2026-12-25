import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArogyamLogo } from '../components/ArogyamLogo';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n/translations';

export function SplashPage() {
  const navigate = useNavigate();
  const { language } = useAuth();
  const copy = t(language);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      navigate('/roles', { replace: true });
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [navigate]);

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[#F7FAF9] px-6">
      {/* Real high-key modern glass hospital architectural backdrop (soft colorless mist) */}
      <img
        src="/src/assets/images/splash_hospital_backdrop_1798217064597.jpg"
        alt="AROGYAM"
        referrerPolicy="no-referrer"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-bottom opacity-60 grayscale-[35%]"
      />

      {/* Luminous pearl-white center veil for crystal-clear logo legibility */}
      <div
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_50%_46%,rgba(255,255,255,0.88)_0%,rgba(248,252,251,0.58)_55%,rgba(232,244,242,0.45)_100%)]"
        aria-hidden="true"
      />

      {/* Delicate light aqua-mint top-left corner curve */}
      <svg
        className="pointer-events-none fixed left-0 top-0 h-44 w-64 sm:h-60 sm:w-80"
        viewBox="0 0 320 240"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M0 0H290C215 62 150 52 98 118C58 168 28 176 0 212V0Z"
          fill="#9CE6DA"
          fillOpacity="0.32"
        />
        <path
          d="M0 0H195C138 44 92 40 58 92C34 128 16 135 0 158V0Z"
          fill="#6FD3C4"
          fillOpacity="0.18"
        />
      </svg>

      {/* Delicate light aqua-mint bottom-right corner curve */}
      <svg
        className="pointer-events-none fixed bottom-0 right-0 h-44 w-64 sm:h-60 sm:w-80"
        viewBox="0 0 320 240"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M320 240H30C105 178 170 188 222 122C262 72 292 64 320 28V240Z"
          fill="#9CE6DA"
          fillOpacity="0.3"
        />
        <path
          d="M320 240H125C182 196 228 200 262 148C286 112 304 105 320 82V240Z"
          fill="#6FD3C4"
          fillOpacity="0.18"
        />
      </svg>

      {/* Pure centered Logo + AROGYAM + progress bar */}
      <main className="relative z-10 flex flex-col items-center text-center animate-fade-up">
        <div className="mb-3 flex items-center justify-center rounded-full bg-white/65 p-3 shadow-[0_12px_40px_rgba(18,90,115,0.08)] backdrop-blur-sm">
          <ArogyamLogo size={132} />
        </div>

        <h1 className="font-display text-5xl font-extrabold tracking-[0.06em] text-[#125A73] sm:text-6xl">
          {copy.appName}
        </h1>

        <div className="mt-10 h-1.5 w-52 overflow-hidden rounded-full bg-white/85 ring-1 ring-[#CBECE5]">
          <div className="h-full w-full rounded-full bg-gradient-to-r from-[#125A73] via-[#28A9A3] to-[#7EE8D8] animate-splash-progress" />
        </div>
      </main>
    </div>
  );
}
