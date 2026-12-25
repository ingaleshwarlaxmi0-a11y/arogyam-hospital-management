import {
  ArrowRight,
  ClipboardList,
  Globe,
  Pill,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ArogyamLogo } from '../components/ArogyamLogo';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n/translations';
import type { UserRole } from '../types';

const ROLE_META: Array<{ role: UserRole; icon: typeof UserRound }> = [
  { role: 'patient', icon: UserRound },
  { role: 'doctor', icon: Stethoscope },
  { role: 'pharmacist', icon: Pill },
  { role: 'receptionist', icon: ClipboardList },
  { role: 'admin', icon: ShieldCheck },
];

export function RoleSelectionPage() {
  const navigate = useNavigate();
  const { language, setLanguage } = useAuth();
  const copy = t(language);

  return (
    <div className="min-h-screen bg-[#F7FAFA] text-[#0D1F3C]">
      <header className="border-b border-[#DCE7E5] bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-8 px-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#0D1F3C] whitespace-nowrap shrink-0"
          >
            <ArogyamLogo size={32} />
            {copy.appName}
          </button>

          <button
            type="button"
            onClick={() => setLanguage(language === 'en' ? 'kn' : 'en')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCE7E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D1F3C] transition-colors hover:bg-[#EDF8F5] whitespace-nowrap shrink-0"
          >
            <Globe className="h-3.5 w-3.5 text-[#0B7A75]" />
            {language === 'en' ? 'ಕನ್ನಡ' : 'English'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-16">
        <div className="mx-auto max-w-md text-center animate-fade-up">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0D1F3C] sm:text-4xl">
            {copy.whoAreYou}
          </h1>
          <p className="mt-2 text-sm text-[#516278]">{copy.roleSubtitle}</p>
        </div>

        <section aria-label="Role selection" className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ROLE_META.map(({ role, icon: Icon }) => {
            const info = copy.roles[role];
            return (
              <button
                key={role}
                type="button"
                onClick={() => navigate(`/auth/${role}`)}
                className="group flex items-center justify-between gap-4 rounded-xl border border-[#DCE7E5] bg-white p-5 text-left transition-all hover:-translate-y-0.5 hover:border-[#0B7A75] hover:shadow-sm"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EDF8F5] text-[#0B7A75] transition-colors group-hover:bg-[#0B7A75] group-hover:text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-[#0D1F3C] truncate">{info.title}</h2>
                    <p className="mt-0.5 text-xs text-[#516278] truncate">{info.desc}</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#516278] transition-all group-hover:translate-x-0.5 group-hover:text-[#0B7A75]" />
              </button>
            );
          })}
        </section>

        <footer className="mt-16 text-center text-xs text-[#516278]">
          {copy.prototypeNote}
        </footer>
      </main>
    </div>
  );
}
