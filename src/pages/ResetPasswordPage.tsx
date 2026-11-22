import { useState, useEffect } from 'react';
import type { FormEvent, FC } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, Circle, AlertCircle, ArrowLeft, Lock, Laptop } from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Footer } from '../components/layout/Footer';
import { PasswordInput } from '../components/ui/PasswordInput';
import { LoadingButton } from '../components/ui/LoadingButton';
import { PATHS } from '../routes/paths';
import { resetPassword } from '../services/authService';

export const ResetPasswordPage: FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const email = (location.state?.email as string | undefined) || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (!email) {
      navigate(PATHS.FORGOT_PASSWORD, { replace: true });
    }
  }, [email, navigate]);

  // Live password validation rules
  const hasMinLength = newPassword.length >= 8;
  const hasUppercase = /[A-Z]/.test(newPassword);
  const hasNumber = /[0-9]/.test(newPassword);
  const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>_\-+=\\/[\]~`';]/.test(newPassword);
  const passwordsMatch = newPassword !== '' && newPassword === confirmPassword;

  const isFormValid = hasMinLength && hasUppercase && hasNumber && hasSpecialChar && passwordsMatch;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!hasMinLength) {
      setErrorMessage('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.');
      return;
    }
    if (!hasUppercase) {
      setErrorMessage('يجب أن تحتوي كلمة المرور على حرف كبير واحد على الأقل (A-Z).');
      return;
    }
    if (!hasNumber) {
      setErrorMessage('يجب أن تحتوي كلمة المرور على رقم واحد على الأقل (0-9).');
      return;
    }
    if (!hasSpecialChar) {
      setErrorMessage('يجب أن تحتوي كلمة المرور على رمز خاص واحد على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('كلمتا المرور غير متطابقتين.');
      return;
    }

    setIsSubmitting(true);
    const result = await resetPassword({
      email,
      newPassword,
      confirmPassword,
    });
    setIsSubmitting(false);

    if (result.success) {
      setIsSuccess(true);
      setTimeout(() => {
        navigate(PATHS.LOGIN);
      }, 1800);
    } else {
      setErrorMessage(result.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#F5F6F8] dark:bg-[#0B0F19] text-[#09152B] dark:text-[#F8FAFC] font-cairo antialiased selection:bg-emerald-100 selection:text-emerald-900">
      <Navbar />

      <main className="flex-grow max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-14 flex items-center justify-center">
        <div className="w-full max-w-5xl bg-white dark:bg-[#111827] rounded-3xl shadow-xs overflow-hidden flex flex-col lg:flex-row border border-slate-200/80 dark:border-slate-800 min-h-[600px]">
          
          {/* Left Side: Mockup & Security Note */}
          <div className="hidden lg:flex lg:w-1/2 bg-slate-50/70 dark:bg-[#0B0F19]/40 p-10 flex-col justify-between relative overflow-hidden border-l border-slate-200/80 dark:border-slate-800">
            {/* Background Pattern */}
            <div className="absolute inset-0 bg-[radial-gradient(#09152B0a_1px,transparent_1px)] [background-size:18px_18px] pointer-events-none" />

            {/* Top Badge */}
            <div className="relative z-10">
              <span className="inline-flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-bold px-3 py-1.5 rounded-full border border-emerald-200/60 dark:border-emerald-800/50">
                <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                تعيين كلمة مرور آمنة
              </span>
            </div>

            {/* Center Laptop / Isometric Graphic Mockup */}
            <div className="relative z-10 my-auto flex flex-col items-center justify-center py-4">
              <div className="relative w-64 h-48 bg-white dark:bg-[#111827] rounded-2xl p-5 shadow-xs border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 p-3 shadow-lg shadow-emerald-500/30 flex items-center justify-center mb-3">
                  <ShieldCheck className="w-10 h-10 text-white" />
                </div>
                <div className="h-2 w-32 bg-slate-200 dark:bg-slate-700 rounded-full mb-2" />
                <div className="h-2 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
                <div className="absolute bottom-2 right-2 text-slate-300 dark:text-slate-600">
                  <Laptop className="w-5 h-5" />
                </div>
              </div>
            </div>

            {/* Bottom Card */}
            <div className="relative z-10 bg-white/90 dark:bg-[#111827]/90 backdrop-blur-md rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs text-center">
              <div className="flex items-center justify-center gap-2 mb-1.5">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h4 className="font-cairo font-bold text-base text-[#09152B] dark:text-[#F8FAFC]">
                  أمان بياناتك أولويتنا
                </h4>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
                نحن نستخدم أحدث تقنيات التشفير لضمان سرية وأمان معلوماتك المالية في جميع الأوقات.
              </p>
            </div>
          </div>

          {/* Right Side: Reset Password Form */}
          <div className="w-full lg:w-1/2 p-8 sm:p-12 lg:p-14 flex flex-col justify-center">
            <div className="max-w-md w-full mx-auto">
              
              {/* Back to login */}
              <div className="mb-5 text-right">
                <button
                  type="button"
                  onClick={() => navigate(PATHS.LOGIN)}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors group cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 transform group-hover:-translate-x-0.5 transition-transform" />
                  <span>العودة لتسجيل الدخول</span>
                </button>
              </div>

              {/* Title & Subtitle */}
              <div className="text-right mb-6">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#09152B] dark:text-[#F8FAFC] font-cairo tracking-tight mb-2">
                  تعيين كلمة مرور جديدة
                </h1>
                <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm leading-relaxed">
                  الرجاء إدخال كلمة المرور الجديدة وتأكيدها. تأكد من اختيار كلمة مرور قوية وآمنة.
                </p>
              </div>

              {/* Status Alerts */}
              {isSuccess && (
                <div className="mb-6 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 flex items-center gap-3 shadow-xs animate-fade-in">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span className="font-medium text-sm">
                    تم تحديث كلمة المرور بنجاح! جاري تحويلك لصفحة تسجيل الدخول...
                  </span>
                </div>
              )}

              {errorMessage && (
                <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-800 dark:text-red-300 flex items-center gap-3 shadow-xs animate-fade-in">
                  <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0" />
                  <span className="font-medium text-sm">{errorMessage}</span>
                </div>
              )}

              {/* Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <PasswordInput
                  label="كلمة المرور الجديدة"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                />

                <PasswordInput
                  label="تأكيد كلمة المرور"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                />

                {/* Password Strength Checklist */}
                <div className="bg-[#F8FAFC] dark:bg-[#0B0F19]/60 p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-right space-y-2 text-xs">
                  <p className="font-bold text-[#09152B] dark:text-[#F8FAFC] mb-2 font-cairo">
                    يجب أن تحتوي كلمة المرور على:
                  </p>

                  <div className="flex items-center gap-2">
                    {hasMinLength ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600 flex-shrink-0" />
                    )}
                    <span className={hasMinLength ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                      8 أحرف على الأقل
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {hasUppercase ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600 flex-shrink-0" />
                    )}
                    <span className={hasUppercase ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                      حرف كبير واحد على الأقل (A-Z)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {hasNumber ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600 flex-shrink-0" />
                    )}
                    <span className={hasNumber ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                      رقم واحد على الأقل (0-9)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {hasSpecialChar ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600 flex-shrink-0" />
                    )}
                    <span className={hasSpecialChar ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                      رمز خاص واحد (&quot;!@#$%^&amp;*&quot;)
                    </span>
                  </div>

                  {confirmPassword.length > 0 && (
                    <div className="flex items-center gap-2 pt-1 border-t border-slate-200 dark:border-slate-800 mt-2">
                      {passwordsMatch ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-red-400 flex-shrink-0" />
                      )}
                      <span className={passwordsMatch ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-red-500'}>
                        {passwordsMatch ? 'كلمتا المرور متطابقتان' : 'كلمتا المرور غير متطابقتين'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Submit Button */}
                <div className="pt-2">
                  <LoadingButton
                    isLoading={isSubmitting}
                    disabled={!isFormValid && confirmPassword.length > 0}
                    loadingLabel="جاري التحديث..."
                    className="bg-[#058b42] hover:bg-[#047738] shadow-xs text-white font-bold h-12 disabled:opacity-50 cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                    <span>تحديث كلمة المرور</span>
                  </LoadingButton>
                </div>
              </form>

              {/* Back to login button */}
              <div className="text-center pt-4">
                <button
                  type="button"
                  onClick={() => navigate(PATHS.LOGIN)}
                  className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 font-semibold hover:underline transition-colors cursor-pointer"
                >
                  العودة لتسجيل الدخول
                </button>
              </div>

            </div>
          </div>

        </div>
      </main>

      <Footer />
    </div>
  );
};
