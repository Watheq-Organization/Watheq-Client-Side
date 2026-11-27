import { useState } from 'react';
import type { FormEvent, FC } from 'react';
import { Phone, ShieldCheck, Zap, Lock, ArrowLeft, AlertCircle, Apple, KeyRound } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Navbar } from '../components/layout/Navbar';
import { Footer } from '../components/layout/Footer';
import { IconInput, ICON_INPUT_FONT_SANS_CLASSNAME } from '../components/ui/IconInput';
import { PasswordInput } from '../components/ui/PasswordInput';
import { LoadingButton } from '../components/ui/LoadingButton';
import { SocialAuthButton } from '../components/auth/SocialAuthButton';
import { GoogleIcon } from '../components/icons/GoogleIcon';
import { Logo } from '../components/Logo';
import { loginUser, verifyLoginTwoFactor, initiateGoogleLogin } from '../services/authService';
import { PATHS } from '../routes/paths';
import { useAuth } from '../hooks/useAuth';
import type { LoginFormData } from '../types/auth';

export const LoginPage: FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [formData, setFormData] = useState<LoginFormData>({
    phone: '',
    password: '',
    rememberMe: false,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    () => (location.state as { error?: string } | null)?.error ?? null
  );
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [twoFactorToken, setTwoFactorToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoNotice(null);

    setIsSubmitting(true);
    const result = await loginUser(formData);
    setIsSubmitting(false);

    if (result.success) {
      if (result.requiresTwoFactor && result.twoFactorToken) {
        setTwoFactorToken(result.twoFactorToken);
        setTwoFactorCode('');
        setUseRecoveryCode(false);
        return;
      }
      if (result.token) {
        login(result.token, result.refreshToken);
        navigate(PATHS.DASHBOARD);
      } else {
        // Backend reported success but returned no token — we can't
        // authenticate the user without one, so don't pretend we did.
        setErrorMessage('تعذر تسجيل الدخول. يرجى المحاولة مرة أخرى.');
      }
    } else {
      setErrorMessage(result.message);
    }
  };

  const handleVerifyTwoFactor = async (e: FormEvent) => {
    e.preventDefault();
    if (!twoFactorToken) return;
    if (!twoFactorCode.trim()) {
      setErrorMessage(useRecoveryCode ? 'يرجى إدخال رمز الاسترداد.' : 'يرجى إدخال رمز تطبيق المصادقة.');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    const result = await verifyLoginTwoFactor({
      twoFactorToken,
      code: twoFactorCode,
      useRecoveryCode,
    });
    setIsSubmitting(false);

    if (result.success && result.token) {
      login(result.token, result.refreshToken);
      navigate(PATHS.DASHBOARD);
    } else {
      setErrorMessage(result.message || 'رمز التحقق غير صحيح أو منتهي الصلاحية.');
    }
  };

  const handleForgotPassword = () => {
    navigate(PATHS.FORGOT_PASSWORD);
  };

  const handleSocialAuth = (provider: 'Google' | 'Apple') => {
    if (provider === 'Google') {
      initiateGoogleLogin();
      return;
    }
    setInfoNotice(`تسجيل الدخول عبر ${provider} غير متاح حالياً.`);
  };


  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#F5F6F8] dark:bg-[#0B0F19] text-[#09152B] dark:text-[#F8FAFC] font-cairo antialiased selection:bg-emerald-100 selection:text-emerald-900">
      <Navbar />

      <main className="flex-grow max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-14">
        {errorMessage && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-800 dark:text-red-300 flex items-center gap-3 shadow-xs animate-fade-in">
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0" />
            <span className="font-medium text-sm">{errorMessage}</span>
          </div>
        )}

        {infoNotice && (
          <div className="mb-6 p-4 rounded-xl bg-slate-50 dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 flex items-center gap-3 shadow-xs animate-fade-in">
            <AlertCircle className="w-5 h-5 text-slate-500 dark:text-slate-400 flex-shrink-0" />
            <span className="font-medium text-sm">{infoNotice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          {/* Left Column (In visual layout): Login Card */}
          <div className="lg:col-span-6 w-full max-w-xl mx-auto lg:mx-0">
            <div className="bg-white dark:bg-[#111827] rounded-2xl p-6 sm:p-9 shadow-xs border border-slate-200/80 dark:border-slate-800">
              {twoFactorToken ? (
                /* 2FA Challenge Verification Form */
                <form onSubmit={handleVerifyTwoFactor} className="space-y-5">
                  <div className="text-right mb-4">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-xs font-bold mb-3 border border-emerald-200 dark:border-emerald-800/50">
                      <ShieldCheck className="w-4 h-4" />
                      <span>التحقق بخطوتين (2FA)</span>
                    </div>
                    <h2 className="text-2xl font-extrabold text-[#09152B] dark:text-[#F8FAFC] font-cairo tracking-tight">
                      أدخل رمز التحقق
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 font-normal">
                      {useRecoveryCode
                        ? 'أدخل أحد رموز الاسترداد الاحتياطية الخاصة بحسابك للمتابعة.'
                        : 'افتح تطبيق المصادقة (Google / Microsoft Authenticator) وأدخل الرمز المكون من 6 أرقام.'}
                    </p>
                  </div>

                  {/* Mode Switcher: Authenticator vs Recovery Code */}
                  <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setUseRecoveryCode(false);
                        setTwoFactorCode('');
                        setErrorMessage(null);
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        !useRecoveryCode
                          ? 'bg-white dark:bg-[#111827] text-[#09152B] dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      رمز تطبيق المصادقة
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUseRecoveryCode(true);
                        setTwoFactorCode('');
                        setErrorMessage(null);
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        useRecoveryCode
                          ? 'bg-white dark:bg-[#111827] text-[#09152B] dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      رمز الاسترداد (Recovery)
                    </button>
                  </div>

                  <IconInput
                    label={useRecoveryCode ? 'رمز الاسترداد' : 'رمز التحقق (6 أرقام)'}
                    icon={<KeyRound className="w-4 h-4" />}
                    type="text"
                    required
                    dir="ltr"
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value)}
                    placeholder={useRecoveryCode ? 'ABCD-EFGH-IJKL' : '123456'}
                    className={`${ICON_INPUT_FONT_SANS_CLASSNAME} text-center tracking-widest font-bold`}
                  />

                  <div className="pt-2 space-y-3">
                    <LoadingButton isLoading={isSubmitting} loadingLabel="جاري التحقق...">
                      <ShieldCheck className="w-5 h-5" />
                      <span>تأكيد وتسجيل الدخول</span>
                    </LoadingButton>

                    <button
                      type="button"
                      onClick={() => {
                        setTwoFactorToken(null);
                        setTwoFactorCode('');
                        setErrorMessage(null);
                      }}
                      className="w-full py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-[#09152B] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      العودة لتعديل رقم الجوال وكلمة المرور
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {/* Form Heading */}
                  <div className="text-right mb-6">
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-[#09152B] dark:text-[#F8FAFC] font-cairo tracking-tight">
                      تسجيل الدخول
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 font-normal">
                      مرحباً بك مجدداً، أدخل بياناتك للوصول إلى لوحة التحكم
                    </p>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-4">
                <IconInput
                  label="رقم الجوال"
                  icon={<Phone className="w-4 h-4" />}
                  type="tel"
                  required
                  dir="rtl"
                  value={formData.phone}
                  onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                  placeholder="أدخل رقمك"
                  className={ICON_INPUT_FONT_SANS_CLASSNAME}
                />

                <PasswordInput
                  label="كلمة المرور"
                  required
                  value={formData.password}
                  onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="••••••••"
                  labelExtra={
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      className="text-xs sm:text-sm text-emerald-700 font-semibold hover:underline"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  }
                />

                {/* Remember Me Checkbox */}
                <div className="flex items-center gap-2 pt-1 text-right justify-start select-none">
                  <input
                    type="checkbox"
                    id="rememberMe"
                    checked={formData.rememberMe}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, rememberMe: e.target.checked }))
                    }
                    className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                  />
                  <label htmlFor="rememberMe" className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 cursor-pointer">
                    تذكرني على هذا الجهاز
                  </label>
                </div>

                {/* Submit CTA Button */}
                <div className="pt-2">
                  <LoadingButton isLoading={isSubmitting} loadingLabel="جاري تسجيل الدخول...">
                    <ArrowLeft className="w-5 h-5" />
                    <span>تسجيل الدخول</span>
                  </LoadingButton>
                </div>

                {/* Social Login Divider */}
                <div className="flex items-center gap-3 pt-2">
                  <div className="flex-1 h-px bg-slate-200/80 dark:bg-slate-800" />
                  <span className="text-xs text-slate-400 whitespace-nowrap">أو سجل الدخول عبر</span>
                  <div className="flex-1 h-px bg-slate-200/80 dark:bg-slate-800" />
                </div>

                {/* Social Auth Buttons */}
                <div className="grid grid-cols-2 gap-3">
                  <SocialAuthButton
                    label="Google"
                    icon={<GoogleIcon className="w-4 h-4" />}
                    onClick={() => handleSocialAuth('Google')}
                  />
                  <SocialAuthButton
                    label="Apple"
                    icon={<Apple className="w-4 h-4" />}
                    onClick={() => handleSocialAuth('Apple')}
                  />
                </div>

                {/* Sign Up Redirect */}
                <div className="text-center pt-3 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  <span>ليس لديك حساب؟ </span>
                  <button
                    type="button"
                    onClick={() => navigate(PATHS.REGISTER)}
                    className="text-[#09152B] dark:text-[#F8FAFC] font-bold hover:underline hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors"
                  >
                    إنشاء حساب جديد
                  </button>
                </div>

                {/* Security Info */}
                <div className="flex items-center justify-center gap-2 pt-2 text-[11px] text-slate-400">
                  <Lock className="w-3 h-3" />
                  <span>اتصال مشفر وآمن 256-بت</span>
                </div>
              </form>
                </>
              )}
            </div>
          </div>

          {/* Right Column: Brand Section */}
          <div className="lg:col-span-6 space-y-6 text-center flex flex-col items-center">
            <Logo variant="emblem-only" size="xl" />

            <div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-[#09152B] dark:text-[#F8FAFC] font-cairo tracking-tight leading-tight">
                نظام إدارة الديون الذكي
              </h1>
              <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-3 leading-relaxed max-w-md mx-auto">
                وثّق يوفر لك منصة آمنة وموثوقة لتوثيق ومتابعة التحصيلات المالية بكل سهولة وكفاءة. انضم الآن لآلاف التجار والمؤسسات.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3.5 w-full max-w-md">
              <div className="group bg-white dark:bg-[#111827] rounded-2xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-xs flex flex-col items-center gap-2.5 text-center transition-all duration-300 hover:border-emerald-500/40 hover:shadow-md hover:-translate-y-0.5">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0 transition-transform duration-300 group-hover:scale-105">
                  <Zap className="w-5 h-5" strokeWidth={2} />
                </div>
                <div className="space-y-0.5">
                  <h3 className="font-bold text-[#09152B] dark:text-[#F8FAFC] text-sm sm:text-base leading-snug">
                    سرعة وتوثيق فوري
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                    إشعارات وسندات في ثوانٍ
                  </p>
                </div>
              </div>

              <div className="group bg-white dark:bg-[#111827] rounded-2xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-xs flex flex-col items-center gap-2.5 text-center transition-all duration-300 hover:border-emerald-500/40 hover:shadow-md hover:-translate-y-0.5">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0 transition-transform duration-300 group-hover:scale-105">
                  <ShieldCheck className="w-5 h-5" strokeWidth={2} />
                </div>
                <div className="space-y-0.5">
                  <h3 className="font-bold text-[#09152B] dark:text-[#F8FAFC] text-sm sm:text-base leading-snug">
                    أمان مالي مشفر
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                    حفظ سحابي ومحلي آمن
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};
