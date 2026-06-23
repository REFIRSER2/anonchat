import { useState, useEffect, useCallback } from 'react';
import { Phone, Lock, User, ArrowRight, Check, Loader2, MapPin, AlertTriangle, X } from 'lucide-react';
import { useAuthStore, clearTokens } from '@anon-chat/shared';
import { useTranslation } from 'react-i18next';

interface ExistingAccountInfo {
  uniqueTag: string;
  createdAt: string;
  nickname: string;
}

type Tab = 'login' | 'register';
type RegisterStep = 'phone' | 'verify' | 'account';

export default function AuthPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('login');
  const clearError = useAuthStore((s) => s.clearError);

  // Clear stale tokens on mount to prevent interference with auth API calls
  // (but keep them if auto-login is about to attempt)
  useEffect(() => {
    if (!getAutoLoginCredentials()) {
      clearTokens();
    }
    clearError();
  }, []);

  const switchTab = (newTab: Tab) => {
    clearError();
    setTab(newTab);
  };

  return (
    <div className="h-screen overflow-y-auto flex items-start justify-center p-4 pt-8" style={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 50%, #a78bfa 100%)' }}>
      <div className="w-full max-w-sm my-auto">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-white mb-1">AnonChat</h1>
          <p className="text-sm text-gray-500">{t('auth.subtitle')}</p>
        </div>

        <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl overflow-hidden">
          <div className="flex border-b border-dark-border">
            <button
              onClick={() => switchTab('login')}
              className={`flex-1 py-3 text-sm font-medium transition-colors ${
                tab === 'login'
                  ? 'text-white border-b-2 border-white'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {t('auth.login')}
            </button>
            <button
              onClick={() => switchTab('register')}
              className={`flex-1 py-3 text-sm font-medium transition-colors ${
                tab === 'register'
                  ? 'text-white border-b-2 border-white'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {t('auth.register')}
            </button>
          </div>

          <div className="p-5">
            {tab === 'login' ? <LoginForm /> : <RegisterForm onSwitchToLogin={() => switchTab('login')} />}
          </div>
        </div>
      </div>
    </div>
  );
}

const AUTO_LOGIN_KEY = 'anonchat_auto_login';

function getAutoLoginCredentials(): { phone: string; password: string } | null {
  try {
    const saved = localStorage.getItem(AUTO_LOGIN_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved);
    if (parsed?.phone && parsed?.password) return parsed;
  } catch { /* ignore */ }
  return null;
}

function saveAutoLoginCredentials(phone: string, password: string) {
  localStorage.setItem(AUTO_LOGIN_KEY, JSON.stringify({ phone, password }));
}

export function clearAutoLoginCredentials() {
  localStorage.removeItem(AUTO_LOGIN_KEY);
}

function LoginForm() {
  const { t } = useTranslation();
  const savedCreds = getAutoLoginCredentials();
  const [phone, setPhone] = useState(savedCreds?.phone || '');
  const [password, setPassword] = useState(savedCreds?.password || '');
  const [autoLogin, setAutoLogin] = useState(!!savedCreds);
  const [autoLoginAttempted, setAutoLoginAttempted] = useState(false);
  const login = useAuthStore((s) => s.login);
  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const clearError = useAuthStore((s) => s.clearError);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    clearError();
    try {
      await login(phone, password);
      if (autoLogin) {
        saveAutoLoginCredentials(phone, password);
      } else {
        clearAutoLoginCredentials();
      }
    } catch {
      // error is set in store — clear auto-login on failure
      clearAutoLoginCredentials();
    }
  };

  // Auto-login on mount if saved credentials exist
  useEffect(() => {
    if (savedCreds && !autoLoginAttempted) {
      setAutoLoginAttempted(true);
      handleSubmit();
    }
  }, []);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-xs text-gray-400 mb-1.5">{t('auth.phone')}</label>
        <div className="relative">
          <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t('auth.phonePlaceholder')}
            className="w-full pl-10 pr-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-500"
            required
          />
        </div>
      </div>

      <div>
        <label className="block text-xs text-gray-400 mb-1.5">{t('auth.password')}</label>
        <div className="relative">
          <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('auth.passwordPlaceholder')}
            className="w-full pl-10 pr-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-500"
            required
          />
        </div>
      </div>

      {/* Auto-login checkbox */}
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <div
          onClick={() => setAutoLogin(!autoLogin)}
          className={`w-4 h-4 border flex items-center justify-center transition-colors ${
            autoLogin ? 'bg-white border-white' : 'bg-dark-bg-tertiary border-dark-border'
          }`}
        >
          {autoLogin && <Check size={10} className="text-black" />}
        </div>
        <span className="text-xs text-gray-400">자동 로그인</span>
      </label>

      {error && (
        <p className="text-xs text-red-500">{error}</p>
      )}

      <button
        type="submit"
        disabled={isLoading || !phone || !password}
        className="w-full py-2.5 bg-white text-black rounded-xl text-sm font-medium disabled:opacity-30 flex items-center justify-center gap-2"
      >
        {isLoading ? (
          <Loader2 size={16} className="animate-spin" />
        ) : (
          <>
            {t('auth.loginButton')}
            <ArrowRight size={16} />
          </>
        )}
      </button>
    </form>
  );
}

/** Reverse geocode coordinates to get ISO country code */
async function reverseGeocodeCountry(lat: number, lng: number): Promise<string | null> {
  try {
    const response = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`
    );
    if (!response.ok) return null;
    const data = await response.json();
    return data.countryCode || null;
  } catch {
    return null;
  }
}

/** Request browser geolocation and return GPS country code */
function requestGpsCountry(): Promise<string | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const country = await reverseGeocodeCountry(
          position.coords.latitude,
          position.coords.longitude
        );
        resolve(country);
      },
      () => {
        // User denied or error - resolve null
        resolve(null);
      },
      { timeout: 10000, enableHighAccuracy: false }
    );
  });
}

function RegisterForm({ onSwitchToLogin }: { onSwitchToLogin: () => void }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<RegisterStep>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [codeVerified, setCodeVerified] = useState(false);
  const [gpsCountry, setGpsCountry] = useState<string | null>(null);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'requesting' | 'granted' | 'denied'>('idle');

  // Existing account modal state
  const [existingAccount, setExistingAccount] = useState<ExistingAccountInfo | null>(null);
  const [showExistingAccountModal, setShowExistingAccountModal] = useState(false);
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const sendCode = useAuthStore((s) => s.sendCode);
  const verifyCode = useAuthStore((s) => s.verifyCode);
  const deleteAccountByPhone = useAuthStore((s) => s.deleteAccountByPhone);
  const register = useAuthStore((s) => s.register);
  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const clearError = useAuthStore((s) => s.clearError);

  // Request geolocation when moving to account step
  const requestGeolocation = useCallback(async () => {
    setGeoStatus('requesting');
    const country = await requestGpsCountry();
    if (country) {
      setGpsCountry(country);
      setGeoStatus('granted');
    } else {
      setGeoStatus('denied');
    }
  }, []);

  const handleSendCode = async () => {
    clearError();
    try {
      await sendCode(phone, 'register');
      setCodeSent(true);
      setStep('verify');
    } catch {
      // error is set in store
    }
  };

  const handleVerifyCode = async () => {
    clearError();
    try {
      const result = await verifyCode(phone, code, 'register');
      if (result.verified) {
        setCodeVerified(true);

        // Check if there's an existing account with this phone
        if (result.existingAccount) {
          setExistingAccount(result.existingAccount);
          setShowExistingAccountModal(true);
          // Don't advance to account step yet - wait for user choice
        } else {
          setStep('account');
          // Start requesting geolocation in background
          requestGeolocation();
        }
      }
    } catch {
      // error is set in store
    }
  };

  const handleExistingAccountLogin = () => {
    setShowExistingAccountModal(false);
    onSwitchToLogin();
  };

  const handleExistingAccountDelete = () => {
    setShowExistingAccountModal(false);
    setShowDeleteConfirmModal(true);
  };

  const handleConfirmDelete = async () => {
    setIsDeletingAccount(true);
    clearError();
    try {
      await deleteAccountByPhone(phone);
      setShowDeleteConfirmModal(false);
      setExistingAccount(null);
      setIsDeletingAccount(false);
      // Now proceed to the account details step
      setStep('account');
      requestGeolocation();
    } catch {
      setIsDeletingAccount(false);
      // error is set in store - show it inside the modal
    }
  };

  const handleCancelDelete = () => {
    setShowDeleteConfirmModal(false);
    setShowExistingAccountModal(true);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();

    // If geolocation was denied, show a warning but still allow registration
    // (the server will skip VPN check if gpsCountry is not provided)
    try {
      await register(phone, password, nickname, gpsCountry || undefined);
    } catch {
      // error is set in store
    }
  };

  return (
    <div className="space-y-4">
      {/* Step 1: Phone Number */}
      <div>
        <label className="block text-xs text-gray-400 mb-1.5">{t('auth.phone')}</label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t('auth.phonePlaceholder')}
              disabled={codeSent}
              className="w-full pl-10 pr-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-500 disabled:opacity-50"
            />
          </div>
          {!codeSent && (
            <button
              type="button"
              onClick={handleSendCode}
              disabled={isLoading || !phone || phone.length < 10}
              className="px-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-xs text-white font-medium whitespace-nowrap disabled:opacity-30"
            >
              {isLoading ? <Loader2 size={14} className="animate-spin" /> : t('auth.sendCode')}
            </button>
          )}
          {codeSent && !codeVerified && (
            <button
              type="button"
              onClick={() => { setCodeSent(false); setCode(''); clearError(); }}
              className="px-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-xs text-gray-400 font-medium whitespace-nowrap"
            >
              {t('auth.resend')}
            </button>
          )}
        </div>
      </div>

      {/* Step 2: Verification Code */}
      {step !== 'phone' && (
        <div>
          <label className="block text-xs text-gray-400 mb-1.5">{t('auth.verificationCode')}</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={t('auth.verificationCodePlaceholder')}
              disabled={codeVerified}
              maxLength={6}
              className="flex-1 px-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-white text-center tracking-[0.3em] placeholder-gray-600 focus:outline-none focus:border-gray-500 disabled:opacity-50"
            />
            {!codeVerified ? (
              <button
                type="button"
                onClick={handleVerifyCode}
                disabled={isLoading || code.length !== 6}
                className="px-4 py-2.5 bg-white text-black rounded-xl text-xs font-medium disabled:opacity-30"
              >
                {isLoading ? <Loader2 size={14} className="animate-spin" /> : t('auth.verify')}
              </button>
            ) : (
              <div className="px-4 py-2.5 bg-green-900/30 border border-green-800 rounded-xl flex items-center gap-1 text-green-400 text-xs">
                <Check size={14} />
                {t('auth.verified')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Step 3: Account Details */}
      {step === 'account' && (
        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1.5">{t('auth.nickname')}</label>
            <div className="relative">
              <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder={t('auth.nicknamePlaceholder')}
                maxLength={20}
                className="w-full pl-10 pr-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-400 mb-1.5">{t('auth.password')}</label>
            <div className="relative">
              <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('auth.passwordHint')}
                className="w-full pl-10 pr-3 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-500"
                required
                minLength={8}
              />
            </div>
            {password.length > 0 && (() => {
              const checks = [
                { met: password.length >= 8, label: t('auth.passwordMinLength') },
                { met: /[a-z]/.test(password), label: t('auth.passwordLowercase') },
                { met: /[A-Z]/.test(password), label: t('auth.passwordUppercase') },
                { met: /[0-9]/.test(password), label: t('auth.passwordNumber') },
              ];
              const metCount = checks.filter(c => c.met).length;
              const allMet = metCount === 4;
              return (
                <div className={`mt-2 p-3 rounded-xl border ${allMet ? 'border-green-500/30 bg-green-500/5' : 'border-dark-border bg-dark-bg-tertiary/50'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-[11px] font-semibold ${allMet ? 'text-green-400' : 'text-gray-400'}`}>
                      {allMet ? '모든 조건 충족' : '모든 조건을 충족해야 합니다'}
                    </span>
                    <span className={`text-[11px] font-bold tabular-nums ${allMet ? 'text-green-400' : 'text-gray-500'}`}>
                      {metCount}/4
                    </span>
                  </div>
                  <div className="w-full h-1 bg-dark-bg-tertiary rounded-full overflow-hidden mb-2.5">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${allMet ? 'bg-green-400' : metCount >= 3 ? 'bg-yellow-400' : metCount >= 2 ? 'bg-orange-400' : 'bg-red-400'}`}
                      style={{ width: `${(metCount / 4) * 100}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {checks.map((check, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <span className={`text-[11px] ${check.met ? 'text-green-400' : 'text-red-400'}`}>
                          {check.met ? '\u2713' : '\u2717'}
                        </span>
                        <span className={`text-[11px] ${check.met ? 'text-green-400/80' : 'text-gray-500'}`}>
                          {check.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Geolocation status */}
          <div className="flex items-center gap-2 text-xs">
            <MapPin size={14} className={
              geoStatus === 'granted' ? 'text-green-400' :
              geoStatus === 'requesting' ? 'text-yellow-400 animate-pulse' :
              geoStatus === 'denied' ? 'text-orange-400' :
              'text-gray-500'
            } />
            {geoStatus === 'idle' && (
              <span className="text-gray-500">위치 정보 확인 대기 중</span>
            )}
            {geoStatus === 'requesting' && (
              <span className="text-yellow-400">위치 정보를 확인하고 있습니다...</span>
            )}
            {geoStatus === 'granted' && (
              <span className="text-green-400">위치 확인 완료</span>
            )}
            {geoStatus === 'denied' && (
              <span className="text-orange-400">위치 정보 접근이 거부되었습니다. 위치 확인 없이 가입됩니다.</span>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoading || !nickname || password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || geoStatus === 'requesting'}
            className="w-full py-2.5 bg-white text-black rounded-xl text-sm font-medium disabled:opacity-30 flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <>
                {t('auth.createAccount')}
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      )}

      {error && !showDeleteConfirmModal && (
        <p className="text-xs text-red-500">{error}</p>
      )}

      {/* Existing Account Modal */}
      {showExistingAccountModal && existingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-sm bg-dark-bg-elevated border border-dark-border rounded-2xl overflow-hidden">
            <div className="p-5">
              <div className="flex items-start gap-3 mb-4">
                <div className="p-2 bg-yellow-900/30 rounded-xl shrink-0">
                  <AlertTriangle size={20} className="text-yellow-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-white mb-1">
                    {t('auth.existingAccountTitle')}
                  </h3>
                  <p className="text-xs text-gray-400">
                    {t('auth.existingAccountInfo', {
                      tag: existingAccount.uniqueTag,
                      date: new Date(existingAccount.createdAt).toLocaleDateString(),
                    })}
                  </p>
                </div>
                <button
                  onClick={() => setShowExistingAccountModal(false)}
                  className="p-1 text-gray-500 hover:text-gray-300 shrink-0"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleExistingAccountLogin}
                  className="w-full py-2.5 bg-white text-black rounded-xl text-sm font-medium flex items-center justify-center gap-2 hover:bg-gray-100 transition-colors"
                >
                  {t('auth.existingAccountLogin')}
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  onClick={handleExistingAccountDelete}
                  className="w-full py-2.5 bg-red-900/30 border border-red-800/50 text-red-400 rounded-xl text-sm font-medium hover:bg-red-900/50 transition-colors"
                >
                  {t('auth.existingAccountDelete')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-sm bg-dark-bg-elevated border border-dark-border rounded-2xl overflow-hidden">
            <div className="p-5">
              <div className="flex items-start gap-3 mb-4">
                <div className="p-2 bg-red-900/30 rounded-xl shrink-0">
                  <AlertTriangle size={20} className="text-red-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-white mb-1">
                    {t('auth.deleteAccountConfirmTitle')}
                  </h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    {t('auth.deleteAccountConfirmMessage')}
                  </p>
                </div>
              </div>

              {error && (
                <p className="text-xs text-red-500 mb-3">{error}</p>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={isDeletingAccount}
                  className="w-full py-2.5 bg-red-600 text-white rounded-xl text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2 hover:bg-red-700 transition-colors"
                >
                  {isDeletingAccount ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      {t('auth.deletingAccount')}
                    </>
                  ) : (
                    t('auth.deleteAccountConfirm')
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCancelDelete}
                  disabled={isDeletingAccount}
                  className="w-full py-2.5 bg-dark-bg-tertiary border border-dark-border text-gray-300 rounded-xl text-sm font-medium disabled:opacity-50 hover:bg-dark-bg-secondary transition-colors"
                >
                  {t('auth.deleteAccountCancel')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
