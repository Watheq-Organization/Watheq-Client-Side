import { useState } from 'react';
import type { FormEvent, ChangeEvent, FC } from 'react';
import {
  User,
  Store,
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  Zap,
  ArrowLeft,
  Check,
  AlertCircle,
} from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { Navbar } from './layout/Navbar';
import { Footer } from './layout/Footer';
import { registerUser, initiateGoogleLogin } from '../services/authService';
import { SocialAuthButton } from './auth/SocialAuthButton';
import { GoogleIcon } from './icons/GoogleIcon';
import { PATHS } from '../routes/paths';
import type { RegisterFormData } from '../types/auth';

export const RegisterScreen: FC = () => {
  const navigate = useNavigate();
  const [formState, setFormState] = useState({
    fullName: '',
    storeName: '',
    phone: '',
    email: '',
    password: '',
    agreeTerms: false,
    showPassword: false,
    isSubmitting: false,
  });

  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setFormState((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!formState.agreeTerms) {
      setErrorMessage('يرجى الموافقة على شروط الاستخدام وسياسة الخصوصية للمتابعة.');
      return;
    }

    setFormState((prev) => ({ ...prev, isSubmitting: true }));

    const formData: RegisterFormData = {
      storeName: formState.storeName,
      fullName: formState.fullName,
      phone: formState.phone,
      email: formState.email,
      password: formState.password,
    };

    const result = await registerUser(formData);
    setFormState((prev) => ({ ...prev, isSubmitting: false }));

    if (result.success) {
      try {
        localStorage.setItem(
          'watheq_merchant_profile',
          JSON.stringify({
            businessName: formData.storeName,
            fullName: formData.fullName,
            phoneNumber: formData.phone,
            email: formData.email,
            address: '',
          })
        );
      } catch {
        // Ignore storage errors
      }
      setIsSuccess(true);
      setTimeout(() => navigate(PATHS.VERIFY_OTP, { state: { email: formState.email } }), 1500);
    } else {
      setErrorMessage(result.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#F5F6F8] dark:bg-[#0B0F19] text-[#09152B] dark:text-[#F8FAFC] font-cairo antialiased selection:bg-emerald-100 selection:text-emerald-900">
      {/* 1. Header / Navbar */}
      <Navbar />

      {/* 2. Main Hero & Form Section */}
      <main className="flex-grow max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-14">
        {isSuccess && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 flex items-center gap-3 shadow-xs animate-fade-in">
            <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <span className="font-medium text-sm">
              تم تسجيل الحساب بنجاح! جاري تحويلك لصفحة التحقق من البريد...
            </span>
          </div>
        )}

        {errorMessage && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-800 dark:text-red-300 flex items-center gap-3 shadow-xs animate-fade-in">
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0" />
            <span className="font-medium text-sm">{errorMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          {/* Left Column (In visual layout): Registration Form Card */}
          <div className="lg:col-span-6 w-full max-w-xl mx-auto lg:mx-0">
            <div className="bg-white dark:bg-[#111827] rounded-2xl p-6 sm:p-9 shadow-xs border border-slate-200/80 dark:border-slate-800">
              {/* Form Heading */}
              <div className="text-right mb-6">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#09152B] dark:text-[#F8FAFC] font-cairo tracking-tight">
                  إنشاء حساب جديد
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 font-normal">
                  ابدأ إدارة ديون متجرك بكل ثقة وأمان
                </p>
              </div>

              {/* Registration Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* 2-Columns: Full Name & Store Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Store / Merchant Name */}
                  <div className="space-y-1.5 text-right">
                    <label className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
                      اسم المتجر / التاجر
                    </label>
                    <div className="relative flex items-center">
                      <div className="absolute right-3.5 text-slate-400 pointer-events-none">
                        <Store className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        name="storeName"
                        required
                        value={formState.storeName}
                        onChange={handleChange}
                        placeholder="اسم النشاط التجاري"
                        className="w-full pr-10 pl-3.5 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F19]/60 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-[#09152B] dark:text-[#F8FAFC] placeholder-slate-400 focus:bg-white dark:focus:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-right"
                      />
                    </div>
                  </div>

                  {/* Full Name */}
                  <div className="space-y-1.5 text-right">
                    <label className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
                      الاسم الكامل
                    </label>
                    <div className="relative flex items-center">
                      <div className="absolute right-3.5 text-slate-400 pointer-events-none">
                        <User className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        name="fullName"
                        required
                        value={formState.fullName}
                        onChange={handleChange}
                        placeholder="أدخل اسمك الثلاثي"
                        className="w-full pr-10 pl-3.5 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F19]/60 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-[#09152B] dark:text-[#F8FAFC] placeholder-slate-400 focus:bg-white dark:focus:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-right"
                      />
                    </div>
                  </div>
                </div>

                {/* Phone Number */}
                <div className="space-y-1.5 text-right">
                  <label className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
                    رقم الجوال
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute right-3.5 text-slate-400 pointer-events-none">
                      <Phone className="w-4 h-4" />
                    </div>
                    <input
                      type="tel"
                      name="phone"
                      required
                      value={formState.phone}
                      onChange={handleChange}
                      placeholder="05xxxxxxxx"
                      dir="rtl"
                      className="w-full pr-10 pl-3.5 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F19]/60 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-[#09152B] dark:text-[#F8FAFC] placeholder-slate-400 focus:bg-white dark:focus:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-right font-jakarta tabular-nums"
                    />
                  </div>
                </div>

                {/* Email Address */}
                <div className="space-y-1.5 text-right">
                  <label className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
                    البريد الالكتروني
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute right-3.5 text-slate-400 pointer-events-none">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      name="email"
                      required
                      value={formState.email}
                      onChange={handleChange}
                      placeholder="user@gmail.com"
                      className="w-full pr-10 pl-3.5 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F19]/60 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-[#09152B] dark:text-[#F8FAFC] placeholder-slate-400 focus:bg-white dark:focus:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-right font-jakarta tabular-nums"
                    />
                  </div>
                </div>

                {/* Password */}
                <div className="space-y-1.5 text-right">
                  <label className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
                    كلمة المرور
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute right-3.5 text-slate-400 pointer-events-none">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={formState.showPassword ? 'text' : 'password'}
                      name="password"
                      required
                      value={formState.password}
                      onChange={handleChange}
                      placeholder="••••••••"
                      className="w-full pr-10 pl-11 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F19]/60 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-[#09152B] dark:text-[#F8FAFC] placeholder-slate-400 focus:bg-white dark:focus:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-right font-jakarta"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((prev) => ({
                          ...prev,
                          showPassword: !prev.showPassword,
                        }))
                      }
                      className="absolute left-3.5 text-slate-400 hover:text-slate-600 dark:text-slate-400 focus:outline-none cursor-pointer"
                    >
                      {formState.showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Terms Agreement Checkbox */}
                <div className="flex items-center gap-2 pt-1 text-right justify-start select-none">
                  <input
                    type="checkbox"
                    id="terms"
                    name="agreeTerms"
                    checked={formState.agreeTerms}
                    onChange={handleChange}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                  />
                  <label
                    htmlFor="terms"
                    className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 cursor-pointer"
                  >
                    أوافق على{' '}
                    <Link
                      to={PATHS.TERMS}
                      className="text-emerald-700 dark:text-emerald-400 font-semibold underline hover:text-emerald-800"
                    >
                      شروط الاستخدام
                    </Link>{' '}
                    و{' '}
                    <Link
                      to={PATHS.PRIVACY_POLICY}
                      className="text-emerald-700 dark:text-emerald-400 font-semibold underline hover:text-emerald-800"
                    >
                      سياسة الخصوصية
                    </Link>
                  </label>
                </div>

                {/* Submit CTA Button */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={formState.isSubmitting}
                    className="w-full bg-[#058b42] hover:bg-[#047738] text-white py-3 px-6 rounded-lg font-bold text-base flex items-center justify-center gap-2 shadow-xs transition-all duration-200 active:scale-[0.99] disabled:opacity-75 cursor-pointer"
                  >
                    {formState.isSubmitting ? (
                      <span className="flex items-center gap-2">
                        <svg
                          className="animate-spin h-5 w-5 text-white"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                            fill="none"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8v8H4z"
                          />
                        </svg>
                        جاري الإنشاء...
                      </span>
                    ) : (
                      <>
                        <ArrowLeft className="w-5 h-5" />
                        <span>إنشاء حساب جديد</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Social Login Divider */}
                <div className="flex items-center gap-3 pt-1">
                  <div className="flex-1 h-px bg-slate-200/80 dark:bg-slate-800" />
                  <span className="text-xs text-slate-400 whitespace-nowrap">أو أنشئ حسابك عبر</span>
                  <div className="flex-1 h-px bg-slate-200/80 dark:bg-slate-800" />
                </div>

                {/* Google Sign-in/Sign-up */}
                <div>
                  <SocialAuthButton
                    label="التسجيل بواسطة Google"
                    icon={<GoogleIcon className="w-4 h-4" />}
                    onClick={() => initiateGoogleLogin()}
                  />
                </div>

                {/* Sign In Redirect */}
                <div className="text-center pt-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  <span>لديك حساب بالفعل؟ </span>
                  <button
                    type="button"
                    onClick={() => navigate(PATHS.LOGIN)}
                    className="text-[#09152B] dark:text-[#F8FAFC] font-bold hover:underline hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    تسجيل الدخول
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Right Column: Hero Content & Value Props */}
          <div className="lg:col-span-6 space-y-6 text-right">
            {/* Title & Description */}
            <div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-[#09152B] dark:text-[#F8FAFC] font-cairo tracking-tight leading-tight">
                بناء الثقة يبدأ من{' '}
                <span className="text-emerald-600 dark:text-emerald-400">هنا</span>
              </h1>
              <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-3 leading-relaxed">
                انضم إلى آلاف المتاجر التي تعتمد على وثّق في إدارة وتوثيق العمليات المالية بكل شفافية وموثوقية.
              </p>
            </div>

            {/* Feature Card 1: أمان تام */}
            <div className="group bg-white dark:bg-[#111827] rounded-xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-start gap-4 transition-all duration-300 hover:shadow-md hover:border-emerald-500/40">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0 transition-transform duration-300 group-hover:scale-105">
                <ShieldCheck className="w-5 h-5" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-[#09152B] dark:text-[#F8FAFC] text-base">
                  أمان مالي مشفر
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  تشفير متطور لجميع بياناتك وديونك مع حماية كاملة للخصوصية.
                </p>
              </div>
            </div>

            {/* Feature Card 2: إدارة سريعة */}
            <div className="group bg-white dark:bg-[#111827] rounded-xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-start gap-4 transition-all duration-300 hover:shadow-md hover:border-emerald-500/40">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0 transition-transform duration-300 group-hover:scale-105">
                <Zap className="w-5 h-5" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-[#09152B] dark:text-[#F8FAFC] text-base">
                  سرعة وتوثيق فوري
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  واجهة مستخدم ذكية تسهل عليك إضافة ومتابعة الديون في ثوانٍ معدودة.
                </p>
              </div>
            </div>

            {/* Hero Image */}
            <div className="relative rounded-2xl overflow-hidden shadow-xs border border-slate-200/80 dark:border-slate-800 group">
              <img
                src="/hero-business.jpg"
                alt="فريق عمل وثّق"
                className="w-full h-48 sm:h-56 object-cover object-center transform transition duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent pointer-events-none" />
            </div>
          </div>
        </div>
      </main>

      {/* 3. Footer */}
      <Footer />
    </div>
  );
};
