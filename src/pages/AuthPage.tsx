import { ArrowLeft, Check, Eye, EyeOff, Globe } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArogyamLogo } from '../components/ArogyamLogo';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n/translations';
import { api, getErrorMessage, setApiToken } from '../lib/api';
import {
  getPasswordChecks,
  isStrongPassword,
  isValidEmail,
  isValidPhone10,
  sanitizePhone10,
} from '../lib/validation';
import type { Department, UserRole } from '../types';

const VALID_ROLES: UserRole[] = ['patient', 'doctor', 'pharmacist', 'receptionist', 'admin'];

const inputCls =
  'w-full rounded-lg border border-[#DCE7E5] bg-white px-3.5 py-2.5 text-sm text-[#0D1F3C] placeholder:text-[#9AA5B1] placeholder:font-normal focus:border-[#0B7A75] focus:outline-none';

function PasswordRules({ value }: { value: string }) {
  const checks = getPasswordChecks(value);
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
      {checks.map((c) => (
        <span
          key={c.label}
          className={`inline-flex items-center gap-1 ${c.passed ? 'text-[#0B7A75] font-medium' : 'text-[#8C98A4]'}`}
        >
          {c.passed ? <Check className="h-3 w-3" /> : <span className="inline-block h-1 w-1 rounded-full bg-[#CBD2D9]" />}
          {c.label}
        </span>
      ))}
    </div>
  );
}

export function AuthPage() {
  const { role: rawRole } = useParams();
  const role: UserRole = VALID_ROLES.includes(rawRole as UserRole) ? (rawRole as UserRole) : 'patient';
  const navigate = useNavigate();
  const { login, register, language, setLanguage } = useAuth();
  const copy = t(language);

  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'setup'>('login');
  const [adminExists, setAdminExists] = useState(true);
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register / Admin Setup fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regDeptId, setRegDeptId] = useState('');
  const [regDob, setRegDob] = useState('');
  const [regGender, setRegGender] = useState<'male' | 'female' | 'other'>('female');
  const [regBlood, setRegBlood] = useState('O+');
  const [regAddress, setRegAddress] = useState('');
  const [regEmerName, setRegEmerName] = useState('');
  const [regEmerPhone, setRegEmerPhone] = useState('');
  const [regKycType, setRegKycType] = useState('Health Card');
  const [regKycRef, setRegKycRef] = useState('');

  // Forgot password fields
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    setEmail('');
    setPassword('');
    setError('');
    setNotice('');
    setMode('login');

    if (role === 'admin') {
      api.get('/auth/setup-status')
        .then((res) => {
          const exists = Boolean(res.data.adminExists);
          setAdminExists(exists);
          if (!exists) setMode('setup');
        })
        .catch(() => {});
    }
  }, [role]);

  useEffect(() => {
    api.get('/public/departments')
      .then((res) => {
        setDepartments(res.data.departments || []);
        if (res.data.departments?.[0]?._id) {
          setRegDeptId(res.data.departments[0]._id);
        }
      })
      .catch(() => {});
  }, []);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!isValidEmail(email)) {
      setError('Enter valid email (e.g. name@example.com)');
      return;
    }
    setLoading(true);
    try {
      const user = await login(email.trim(), password, role);
      navigate(`/dashboard/${user.role}`, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleAdminSetup(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!isValidEmail(regEmail)) {
      setError('Enter valid email (e.g. name@example.com)');
      return;
    }
    if (!isValidPhone10(regPhone)) {
      setError('Mobile number must be exactly 10 digits');
      return;
    }
    if (!isStrongPassword(regPassword)) {
      setError('Password must meet all requirements below');
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post('/auth/setup-admin', {
        name: regName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        password: regPassword,
      });
      setApiToken(data.token);
      setAdminExists(true);
      await login(regEmail.trim(), regPassword, 'admin');
      navigate('/dashboard/admin', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!isValidEmail(regEmail)) {
      setError('Enter valid email (e.g. name@example.com)');
      return;
    }
    if (!isValidPhone10(regPhone)) {
      setError('Mobile number must be exactly 10 digits');
      return;
    }
    if (role === 'patient' && !isValidPhone10(regEmerPhone)) {
      setError('Emergency mobile must be exactly 10 digits');
      return;
    }
    if (!isStrongPassword(regPassword)) {
      setError('Password must meet all requirements below');
      return;
    }

    setLoading(true);
    try {
      const res = await register({
        role,
        name: regName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        password: regPassword,
        departmentId: role === 'doctor' ? regDeptId : undefined,
        dob: role === 'patient' ? regDob : undefined,
        gender: role === 'patient' ? regGender : undefined,
        bloodGroup: role === 'patient' ? regBlood : undefined,
        address: role === 'patient' ? regAddress.trim() : undefined,
        emergencyContactName: role === 'patient' ? regEmerName.trim() : undefined,
        emergencyContactPhone: role === 'patient' ? regEmerPhone.trim() : undefined,
        kycIdType: role === 'patient' && regKycRef.trim() ? regKycType : undefined,
        kycIdMasked: role === 'patient' && regKycRef.trim() ? regKycRef.trim() : undefined,
      });

      if (res.pendingApproval) {
        setNotice('Submitted · Awaiting Admin Approval');
        setMode('login');
      } else if (res.user) {
        navigate(`/dashboard/${res.user.role}`, { replace: true });
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestReset() {
    setError('');
    setNotice('');
    if (!isValidEmail(resetEmail)) {
      setError('Enter valid email (e.g. name@example.com)');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: resetEmail.trim() });
      setNotice('Code issued (15 min)');
      if (data.demoResetCode) setIssuedCode(data.demoResetCode);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmReset(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!isStrongPassword(newPassword)) {
      setError('New password must meet all requirements below');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/reset-password', {
        email: resetEmail.trim(),
        code: resetCode.trim(),
        newPassword,
      });
      setNotice('Password updated');
      setIssuedCode('');
      setResetCode('');
      setNewPassword('');
      setMode('login');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7FAFA] text-[#0D1F3C]">
      <header className="border-b border-[#DCE7E5] bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-6 px-6">
          <button
            type="button"
            onClick={() => navigate('/roles')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#516278] hover:text-[#0D1F3C] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            Roles
          </button>

          <div className="flex items-center gap-2 font-display text-base font-bold text-[#0D1F3C]">
            <ArogyamLogo size={32} />
            {copy.appName}
          </div>

          <button
            type="button"
            onClick={() => setLanguage(language === 'en' ? 'kn' : 'en')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7E5] px-3 py-1.5 text-xs font-semibold text-[#0D1F3C] hover:bg-[#EDF8F5] whitespace-nowrap shrink-0"
          >
            <Globe className="h-3.5 w-3.5 text-[#0B7A75]" />
            {language === 'en' ? 'ಕನ್ನಡ' : 'English'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-md px-6 py-10">
        <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 sm:p-8 animate-fade-up">
          <span className="text-xs font-semibold tracking-wide text-[#0B7A75]">
            {copy.roles[role].title}
          </span>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#0D1F3C]">
            {mode === 'setup'
              ? 'Admin Setup'
              : mode === 'login'
              ? 'Sign In'
              : mode === 'register'
              ? 'Register'
              : 'Reset Password'}
          </h1>

          {role !== 'admin' && mode !== 'forgot' && (
            <div className="mt-5 flex gap-1 rounded-lg bg-[#EFF6F5] p-1">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${mode === 'login' ? 'bg-white text-[#0D1F3C] shadow-xs' : 'text-[#516278]'}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setMode('register'); setError(''); }}
                className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${mode === 'register' ? 'bg-white text-[#0D1F3C] shadow-xs' : 'text-[#516278]'}`}
              >
                Register
              </button>
            </div>
          )}

          {error && (
            <div role="alert" className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
              {error}
            </div>
          )}
          {notice && (
            <div className="mt-4 rounded-lg border border-[#A7E4D5] bg-[#EDF8F5] px-3.5 py-2.5 text-xs font-medium text-[#0B7A75]">
              {notice}
            </div>
          )}

          {mode === 'setup' && !adminExists && (
            <form onSubmit={handleAdminSetup} className="mt-5 space-y-3.5" noValidate>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Full Name</label>
                <input required value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="e.g. Full Name" className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Email</label>
                <input type="email" required value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="e.g. name@example.com" className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Mobile Number (10 digits)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(sanitizePhone10(e.target.value))}
                  placeholder="e.g. 9876543210"
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="e.g. Arogyam@123"
                    className={`${inputCls} pr-10`}
                  />
                  <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#516278]" aria-label="Toggle password">
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <PasswordRules value={regPassword} />
              </div>
              <button type="submit" disabled={loading} className="w-full rounded-lg bg-[#0B7A75] py-2.5 text-sm font-semibold text-white hover:bg-[#08615D] disabled:opacity-60">
                {loading ? 'Creating...' : 'Create Admin Account'}
              </button>
            </form>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. name@example.com"
                  className={inputCls}
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-[#0D1F3C]">Password</label>
                  <button type="button" onClick={() => { setResetEmail(email); setMode('forgot'); setError(''); }} className="text-xs font-medium text-[#0B7A75] hover:underline">
                    Forgot?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="e.g. Arogyam@123"
                    className={`${inputCls} pr-10`}
                  />
                  <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#516278]" aria-label="Toggle password">
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={loading} className="w-full rounded-lg bg-[#0B7A75] py-2.5 text-sm font-semibold text-white hover:bg-[#08615D] disabled:opacity-60">
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3" noValidate>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Full Name</label>
                <input required placeholder="e.g. Full Name" value={regName} onChange={(e) => setRegName(e.target.value)} className={inputCls} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Email</label>
                  <input type="email" required placeholder="e.g. name@example.com" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Mobile (10 digits)</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    placeholder="e.g. 9876543210"
                    value={regPhone}
                    onChange={(e) => setRegPhone(sanitizePhone10(e.target.value))}
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
              </div>

              {role === 'doctor' && departments.length > 0 && (
                <select value={regDeptId} onChange={(e) => setRegDeptId(e.target.value)} className={inputCls}>
                  {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              )}

              {role === 'patient' && (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input type="date" required value={regDob} onChange={(e) => setRegDob(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] px-2 py-2 text-xs text-[#0D1F3C]" />
                    <select value={regGender} onChange={(e) => setRegGender(e.target.value as 'male' | 'female' | 'other')} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-2 py-2 text-xs">
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                      <option value="other">Other</option>
                    </select>
                    <select value={regBlood} onChange={(e) => setRegBlood(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-2 py-2 text-xs">
                      {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => <option key={b}>{b}</option>)}
                    </select>
                  </div>
                  <input required placeholder="e.g. Street, City, State" value={regAddress} onChange={(e) => setRegAddress(e.target.value)} className={inputCls} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input required placeholder="Emergency Name" value={regEmerName} onChange={(e) => setRegEmerName(e.target.value)} className={inputCls} />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      placeholder="e.g. 9876543210"
                      value={regEmerPhone}
                      onChange={(e) => setRegEmerPhone(sanitizePhone10(e.target.value))}
                      className={`${inputCls} font-mono-num`}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select value={regKycType} onChange={(e) => setRegKycType(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-2 py-2 text-xs">
                      <option>Health Card</option>
                      <option>Voter ID</option>
                      <option>Ration Card</option>
                    </select>
                    <input placeholder="ID Ref (optional)" value={regKycRef} onChange={(e) => setRegKycRef(e.target.value)} className={inputCls} />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    placeholder="e.g. Arogyam@123"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className={`${inputCls} pr-10`}
                  />
                  <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#516278]" aria-label="Toggle password">
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <PasswordRules value={regPassword} />
              </div>

              <button type="submit" disabled={loading} className="w-full rounded-lg bg-[#0B7A75] py-2.5 text-sm font-semibold text-white hover:bg-[#08615D] disabled:opacity-60">
                {loading ? 'Submitting...' : role === 'patient' ? 'Create Account' : 'Request Access'}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <div className="mt-5 space-y-4">
              <div className="flex gap-2">
                <input type="email" required value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} placeholder="e.g. name@example.com" className={`${inputCls} flex-1`} />
                <button type="button" disabled={loading || !resetEmail} onClick={handleRequestReset} className="rounded-lg bg-[#0D1F3C] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0">
                  Send Code
                </button>
              </div>
              {issuedCode && (
                <div className="rounded-lg bg-[#F7FAFA] px-3 py-2 text-xs text-[#516278]">
                  Code: <strong className="font-mono-num text-[#0D1F3C]">{issuedCode}</strong>
                </div>
              )}
              <form onSubmit={handleConfirmReset} className="space-y-3 border-t border-[#EFF6F5] pt-4" noValidate>
                <input required placeholder="e.g. 123456" value={resetCode} onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className={`${inputCls} font-mono-num`} />
                <div>
                  <input type="password" required placeholder="e.g. Arogyam@123" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputCls} />
                  <PasswordRules value={newPassword} />
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setMode('login')} className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold">Back</button>
                  <button type="submit" disabled={loading} className="flex-1 rounded-lg bg-[#0B7A75] py-2 text-xs font-semibold text-white">Update</button>
                </div>
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
