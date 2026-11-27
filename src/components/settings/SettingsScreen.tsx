import { useState, useEffect, useRef } from 'react';
import type { FC, FormEvent, ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PATHS } from '../../routes/paths';
import {
  Pencil,
  Award,
  User,
  ShieldCheck,
  SlidersHorizontal,
  ChevronLeft,
  Check,
  Loader2,
  AlertCircle,
  Lock,
  Smartphone,
  Globe,
  Moon,
  Sun,
  Monitor,
  RefreshCw,
  Trash2,
  Mail,
  Copy,
  KeyRound,
  Download,
  CheckCircle2
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { TelegramLinkModal } from '../customers/TelegramLinkModal';
import { Sidebar } from '../dashboard/Sidebar';
import { Header } from '../dashboard/Header';
import { useTheme } from '../../context/ThemeContext';
import {
  getMerchantProfile,
  updateMerchantProfile,
  getStoredReminderSettings,
  setStoredReminderSettings,
  DEFAULT_MERCHANT_PROFILE,
} from '../../services/merchantProfileService';
import type { MerchantProfile } from '../../services/merchantProfileService';
import {
  changePassword,
  requestEmailChangeOtp,
  verifyEmailChangeOtp,
  updateBusinessAccount,
  getSecurityStatus,
  setupAuthenticator,
  verifyAuthenticatorSetup,
  disableTwoFactor,
  regenerateRecoveryCodes,
  toSettingsErrorMessage,
} from '../../services/settingsService';
import type {
  AccountSecurityStatus,
  AuthenticatorSetupInfo,
} from '../../services/settingsService';

export const SettingsScreen: FC = () => {
  const navigate = useNavigate();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'profile' | 'telegram' | 'whatsapp' | 'security' | 'preferences'>('profile');

  // Telegram linking state
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState(false);
  const [sendTelegramViaWhatsApp, setSendTelegramViaWhatsApp] = useState(false);
  const [isTelegramLinked, setIsTelegramLinked] = useState<boolean>(() => {
    return localStorage.getItem('watheq_merchant_telegram_linked') === 'true';
  });
  const [showUnlinkConfirm, setShowUnlinkConfirm] = useState(false);
  const [isUnlinkingTelegram, setIsUnlinkingTelegram] = useState(false);

  const confirmUnlinkTelegram = async () => {
    setIsUnlinkingTelegram(true);
    try {
      localStorage.removeItem('watheq_merchant_telegram_linked');
      setIsTelegramLinked(false);
      setShowUnlinkConfirm(false);
      showToast('تم إلغاء ربط Telegram بنجاح!');
    } finally {
      setIsUnlinkingTelegram(false);
    }
  };

  // Profile state
  const [profile, setProfile] = useState<MerchantProfile>(DEFAULT_MERCHANT_PROFILE);
  const [formData, setFormData] = useState<MerchantProfile>(DEFAULT_MERCHANT_PROFILE);
  const [avatarPreview, setAvatarPreview] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reminder & WhatsApp state
  const [autoReminder] = useState<boolean>(() => getStoredReminderSettings().autoReminderEnabled);
  const [messageTemplate] = useState<string>(
    () => getStoredReminderSettings().messageTemplate || 'مرحباً [اسم_العميل]، نذكركم بقرب موعد سداد الدفعة المستحقة بقيمة [المبلغ] لمؤسسة [اسم_المؤسسة]. شكراً لتعاونكم.'
  );

  // Preferences state
  const [language, setLanguage] = useState<'ar' | 'en'>(() => {
    return (localStorage.getItem('app_language') as 'ar' | 'en') || 'ar';
  });
  const { theme, setTheme } = useTheme();

  // Security state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSavingSecurity, setIsSavingSecurity] = useState(false);

  // Real 2FA state
  const [securityStatus, setSecurityStatus] = useState<AccountSecurityStatus>({
    twoFactorEnabled: false,
    authenticatorConfigured: false,
    recoveryCodesRemaining: 0,
  });
  const [isLoadingSecurityStatus, setIsLoadingSecurityStatus] = useState(false);
  const [setupInfo, setSetupInfo] = useState<AuthenticatorSetupInfo | null>(null);
  const [isSettingUp2fa, setIsSettingUp2fa] = useState(false);
  const [verify2faCode, setVerify2faCode] = useState('');
  const [isVerifying2fa, setIsVerifying2fa] = useState(false);

  // Disable 2FA state
  const [showDisable2faForm, setShowDisable2faForm] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableMethod, setDisableMethod] = useState<'code' | 'recovery'>('code');
  const [disableVerificationCode, setDisableVerificationCode] = useState('');
  const [isDisabling2fa, setIsDisabling2fa] = useState(false);

  // Recovery codes state (kept in memory only, never persisted or logged)
  const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false);
  const [isRegeneratingCodes, setIsRegeneratingCodes] = useState(false);
  const [generatedRecoveryCodes, setGeneratedRecoveryCodes] = useState<string[] | null>(null);

  // Email change OTP state
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailOtpInput, setEmailOtpInput] = useState('');
  const [isEmailOtpSent, setIsEmailOtpSent] = useState(false);
  const [isRequestingEmailOtp, setIsRequestingEmailOtp] = useState(false);
  const [isVerifyingEmailOtp, setIsVerifyingEmailOtp] = useState(false);

  // UI status
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    // Apply Language Direction
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
    localStorage.setItem('app_language', language);
  }, [language]);

  useEffect(() => {
    let isMounted = true;

    // Load merchant profile (from backend or local registered data)
    getMerchantProfile()
      .then((data) => {
        if (!isMounted) return;
        setProfile(data);
        setFormData(data);
        if (data.profileImagePath) {
          setAvatarPreview(data.profileImagePath);
        }
        setIsLoadingProfile(false);
      })
      .catch(() => {
        if (!isMounted) return;
        setIsLoadingProfile(false);
      });

    // Load account security & 2FA status
    getSecurityStatus()
      .then((sec) => {
        if (!isMounted) return;
        setSecurityStatus(sec);
      })
      .catch(() => {
        // Ignore silently if unauthenticated/offline
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleAvatarChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        if (base64) {
          setAvatarPreview(base64);
          setFormData((prev) => ({ ...prev, profileImagePath: base64 }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      // 1. Update merchant profile through the API
      const updated = await updateMerchantProfile(formData, selectedFile);
      await updateBusinessAccount({
        businessName: formData.businessName,
        fullName: formData.fullName,
        phoneNumber: formData.phoneNumber,
        address: formData.address,
      }).catch(() => {
        // Fallback already succeeded via updateMerchantProfile
      });
      setProfile(updated);
      setFormData(updated);
      if (updated.profileImagePath) {
        setAvatarPreview(updated.profileImagePath);
      }
      setSelectedFile(undefined);

      // 2. Save reminder settings
      setStoredReminderSettings({
        autoReminderEnabled: autoReminder,
        messageTemplate: messageTemplate,
      });

      showToast('تم حفظ التغييرات بنجاح!');
    } catch (err: unknown) {
      console.error('Save profile error:', err);
      showToast('حدث خطأ أثناء حفظ التغييرات في الخادم. يرجى المحاولة لاحقاً.', 'error');
    } finally {
      setIsSaving(false);
    }
  };


  const handleSaveSecurity = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentPassword.trim()) {
      showToast('يرجى إدخال كلمة المرور الحالية', 'error');
      return;
    }
    if (!newPassword.trim() || newPassword.length < 6) {
      showToast('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('كلمة المرور الجديدة غير متطابقة', 'error');
      return;
    }

    setIsSavingSecurity(true);
    try {
      const res = await changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      showToast(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      showToast(toSettingsErrorMessage(err, 'تعذر تغيير كلمة المرور.'), 'error');
    } finally {
      setIsSavingSecurity(false);
    }
  };

  const handleRequestEmailOtp = async () => {
    if (!newEmailInput.trim() || !newEmailInput.includes('@')) {
      showToast('يرجى إدخال بريد إلكتروني صحيح', 'error');
      return;
    }
    setIsRequestingEmailOtp(true);
    try {
      const res = await requestEmailChangeOtp(newEmailInput);
      setIsEmailOtpSent(true);
      showToast(res.message);
    } catch (err: unknown) {
      showToast(toSettingsErrorMessage(err, 'تعذر إرسال رمز التحقق.'), 'error');
    } finally {
      setIsRequestingEmailOtp(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    if (!emailOtpInput.trim()) {
      showToast('يرجى إدخال رمز التحقق المرسل', 'error');
      return;
    }
    setIsVerifyingEmailOtp(true);
    try {
      const res = await verifyEmailChangeOtp({
        newEmail: newEmailInput,
        otp: emailOtpInput,
      });
      const updatedEmail = newEmailInput.trim();
      setProfile((prev) => ({ ...prev, email: updatedEmail }));
      setFormData((prev) => ({ ...prev, email: updatedEmail }));
      setNewEmailInput('');
      setEmailOtpInput('');
      setIsEmailOtpSent(false);
      showToast(res.message);
    } catch (err: unknown) {
      showToast(toSettingsErrorMessage(err, 'رمز التحقق غير صحيح أو منتهي.'), 'error');
    } finally {
      setIsVerifyingEmailOtp(false);
    }
  };

  const refreshSecurityStatus = async () => {
    setIsLoadingSecurityStatus(true);
    try {
      const sec = await getSecurityStatus();
      setSecurityStatus(sec);
    } catch {
      // Keep previous status on transient error
    } finally {
      setIsLoadingSecurityStatus(false);
    }
  };

  const handleStart2faSetup = async () => {
    setIsSettingUp2fa(true);
    try {
      const info = await setupAuthenticator();
      setSetupInfo(info);
      setVerify2faCode('');
    } catch (err: unknown) {
      showToast(toSettingsErrorMessage(err, 'تعذر تهيئة إعداد التحقق بخطوتين.'), 'error');
    } finally {
      setIsSettingUp2fa(false);
    }
  };

  const handleVerify2faSetup = async () => {
    if (!verify2faCode.trim()) {
      showToast('يرجى إدخال رمز التحقق المكون من 6 أرقام', 'error');
      return;
    }
    setIsVerifying2fa(true);
    try {
      const res = await verifyAuthenticatorSetup(verify2faCode);
      setSetupInfo(null);
      setVerify2faCode('');
      await refreshSecurityStatus();
      showToast(res.message);
    } catch (err: unknown) {
      showToast(toSettingsErrorMessage(err, 'رمز التحقق غير صحيح. يرجى المحاولة مرة أخرى.'), 'error');
    } finally {
      setIsVerifying2fa(false);
    }
  };

  const handleDisable2fa = async () => {
    if (!disablePassword.trim()) {
      showToast('يرجى إدخال كلمة المرور الحالية لتعطيل 2FA', 'error');
      return;
    }
    if (!disableVerificationCode.trim()) {
      showToast(
        disableMethod === 'code'
          ? 'يرجى إدخال رمز تطبيق المصادقة'
          : 'يرجى إدخال رمز الاسترداد',
        'error'
      );
      return;
    }
    setIsDisabling2fa(true);
    try {
      const res = await disableTwoFactor({
        password: disablePassword,
        code: disableMethod === 'code' ? disableVerificationCode : null,
        recoveryCode: disableMethod === 'recovery' ? disableVerificationCode : null,
      });
      setShowDisable2faForm(false);
      setDisablePassword('');
      setDisableVerificationCode('');
      setGeneratedRecoveryCodes(null);
      await refreshSecurityStatus();
      showToast(res.message);
    } catch (err: unknown) {
      showToast(toSettingsErrorMessage(err, 'تعذر تعطيل التحقق بخطوتين.'), 'error');
    } finally {
      setIsDisabling2fa(false);
    }
  };

  const handleRegenerateRecoveryCodes = async () => {
    setIsRegeneratingCodes(true);
    try {
      const codes = await regenerateRecoveryCodes();
      setShowRegenerateConfirm(false);
      setGeneratedRecoveryCodes(codes);
      await refreshSecurityStatus();
      showToast('تم توليد رموز الاسترداد الجديدة. احفظها في مكان آمن!');
    } catch (err: unknown) {
      showToast(toSettingsErrorMessage(err, 'تعذر توليد رموز الاسترداد.'), 'error');
    } finally {
      setIsRegeneratingCodes(false);
    }
  };

  const handleDownloadRecoveryCodes = (codes: string[]) => {
    const content = [
      'Watheq - Two-Factor Authentication Recovery Codes',
      'Keep these codes in a safe place. Each code can only be used once.',
      '',
      ...codes,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'watheq-recovery-codes.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSavePreferences = () => {
    localStorage.setItem('app_language', language);
    // Theme is already saved via ThemeContext
    showToast('تم تحديث تفضيلات النظام بنجاح!');
  };

  return (
    <div
      className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 font-cairo antialiased flex"
      dir={language === 'ar' ? 'rtl' : 'ltr'}
    >
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 animate-bounce">
          <div
            className={`flex items-center gap-2 px-5 py-3 rounded-xl shadow-lg text-sm font-bold text-white transition-all font-cairo ${
              toastMessage.type === 'success' ? 'bg-emerald-600' : 'bg-rose-600'
            }`}
          >
            {toastMessage.type === 'success' ? (
              <Check className="w-5 h-5 stroke-[2.5]" />
            ) : (
              <AlertCircle className="w-5 h-5 stroke-[2.5]" />
            )}
            <span>{toastMessage.text}</span>
          </div>
        </div>
      )}

      {/* Main App Sidebar */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        activeTab="settings"
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:mr-72 transition-all duration-300">
        {/* Unified Top Header */}
        <Header
          onMenuClick={() => setIsSidebarOpen(true)}
          title="الإعدادات"
          hideSearch
        />

        {/* Settings Body */}
        <main className="p-4 sm:p-6 lg:p-8 space-y-6 flex-1 max-w-7xl w-full mx-auto">
          {/* Main Grid: Left content (forms) + Right column (profile, plan, tabs) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Section in visual layout (8 cols in desktop): Dynamic Content based on active tab */}
            <div className="lg:col-span-8 space-y-6 order-2 lg:order-1">
              
              {/* Tab 1: Profile Settings */}
              {activeSettingsTab === 'profile' && (
                <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-6 sm:p-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
                  {/* Card Title */}
                  <div className="text-center mb-8 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-xl sm:text-2xl font-black font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                      إعدادات الملف الشخصي
                    </h2>
                  </div>

                  {isLoadingProfile ? (
                    <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400">
                      <Loader2 className="w-8 h-8 animate-spin text-[#09152B] dark:text-emerald-400" />
                      <span className="text-sm font-medium font-cairo">جاري تحميل بيانات الملف الشخصي...</span>
                    </div>
                  ) : (
                    <form onSubmit={handleSaveProfile} className="space-y-6">
                    {/* Row 1: اسم المؤسسة + اسم المسؤول */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-cairo text-right">
                          اسم المؤسسة
                        </label>
                        <input
                          type="text"
                          name="businessName"
                          value={formData.businessName}
                          onChange={handleInputChange}
                          placeholder="مؤسسة الأفق التجاري"
                          className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all font-cairo"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-cairo text-right">
                          اسم المسؤول
                        </label>
                        <input
                          type="text"
                          name="fullName"
                          value={formData.fullName}
                          onChange={handleInputChange}
                          placeholder="أحمد محمد"
                          className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all font-cairo"
                          required
                        />
                      </div>
                    </div>

                    {/* Row 2: البريد الإلكتروني + رقم الهاتف */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-cairo text-right">
                          البريد الإلكتروني
                        </label>
                        <input
                          type="email"
                          name="email"
                          value={formData.email}
                          onChange={handleInputChange}
                          placeholder="info@alufuq.com"
                          className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all font-jakarta tabular-nums"
                          dir="ltr"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-cairo text-right">
                          رقم الهاتف
                        </label>
                        <input
                          type="tel"
                          name="phoneNumber"
                          value={formData.phoneNumber}
                          onChange={handleInputChange}
                          placeholder="+966 50 123 4567"
                          className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all text-right font-jakarta tabular-nums"
                          dir="ltr"
                          required
                        />
                      </div>
                    </div>

                    {/* Row 3: العنوان */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-cairo text-right">
                        العنوان
                      </label>
                      <input
                        type="text"
                        name="address"
                        value={formData.address}
                        onChange={handleInputChange}
                        placeholder="الرياض، طريق الملك فهد"
                        className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all font-cairo"
                      />
                    </div>

                    {/* Submit Button */}
                    <div className="pt-2 flex justify-start">
                      <button
                        type="submit"
                        disabled={isSaving}
                        className="inline-flex items-center justify-center gap-2 bg-[#09152B] hover:bg-[#0c2b5e] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-7 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all duration-200 shadow-xs cursor-pointer disabled:opacity-70 font-cairo"
                      >
                        {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>حفظ التغييرات</span>
                      </button>
                    </div>
                  </form>
                  )}
                </div>
              )}

              {/* Tab 2: Telegram Linking Card (Matching Customer Telegram Interface) */}
              {(activeSettingsTab === 'telegram' || activeSettingsTab === 'whatsapp') && (
                <div className="bg-white dark:bg-[#111827] rounded-2xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
                  {/* Header: Telegram Icon, Title & Subtitle, Status Badge */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shadow-2xs">
                        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.46.93-4.12 2.73-.39.26-.74.39-1.06.38-.35-.01-1.02-.2-1.52-.36-.62-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .24z" />
                        </svg>
                      </div>
                      <div className="text-right">
                        <h2 className="text-lg sm:text-xl font-black font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                          ربط Telegram
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium font-cairo">
                          كشف الحساب وتنبيهات الديون
                        </p>
                      </div>
                    </div>

                    {isTelegramLinked ? (
                      <span className="px-3.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 rounded-full text-xs font-bold border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5 font-cairo">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                        مرتبط
                      </span>
                    ) : (
                      <span className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-full text-xs font-bold border border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 font-cairo">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                        غير مرتبط
                      </span>
                    )}
                  </div>

                  {/* Description matching Customer Telegram Card style */}
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed text-center px-2 font-medium font-cairo">
                    {isTelegramLinked
                      ? 'تم ربط حساب المتجر بنجاح بروبوت وثّق على تيليجرام. تستلم التنبيهات وإشعارات العمليات وإدارة الحساب بشكل فوري.'
                      : 'عند إنشاء الرابط، يمكنك فتح Telegram أو مسح رمز QR لربط حساب متجرك وتلقي الإشعارات الفورية ومتابعة الديون.'}
                  </p>

                  {/* Send via WhatsApp Option per API specs */}
                  <div className="bg-slate-50/80 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => setSendTelegramViaWhatsApp((prev) => !prev)}
                      className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                        sendTelegramViaWhatsApp ? 'bg-[#25D366]' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                      role="switch"
                      aria-checked={sendTelegramViaWhatsApp}
                    >
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white dark:bg-slate-800 shadow-md ring-0 transition duration-200 ease-in-out ${
                          sendTelegramViaWhatsApp ? '-translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>

                    <div className="text-right">
                      <h3 className="text-sm font-bold text-[#09152B] dark:text-[#F8FAFC] font-cairo">
                        إرسال الرابط عبر WhatsApp
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5 font-cairo">
                        إرسال رابط تفعيل بوت Telegram تلقائياً إلى رقم هاتفك المسجل ({profile.phoneNumber || 'رقم هاتفك'})
                      </p>
                    </div>
                  </div>

                  {/* Action Buttons matching Customer Telegram Card */}
                  {isTelegramLinked ? (
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowUnlinkConfirm(true)}
                        className="py-2.5 px-4 rounded-xl text-rose-600 dark:text-rose-400 font-bold text-xs sm:text-sm border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors flex items-center justify-center gap-1.5 cursor-pointer font-cairo"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>إلغاء الربط</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsTelegramModalOpen(true)}
                        className="py-2.5 px-4 rounded-xl text-sky-600 dark:text-sky-400 font-bold text-xs sm:text-sm border border-sky-200 dark:border-sky-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors flex items-center justify-center gap-1.5 cursor-pointer font-cairo"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>تجديد الرابط</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsTelegramModalOpen(true)}
                      className="w-full py-2.5 px-4 bg-[#09152B] hover:bg-[#0c2b5e] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.99] cursor-pointer font-cairo"
                    >
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm13-2h3v2h-3zm-5 0h3v2h-3zm3 2h2v3h-2zm-3 3h3v2h-3zm3 2h2v3h-2zm-2 0h2v3h-2zm-1-2h2v2h-2zm-2-1h2v2h-2z" />
                      </svg>
                      <span>عرض رمز QR ورابط Telegram</span>
                    </button>
                  )}
                </div>
              )}

              {/* Tab 3: Security & Access */}
              {activeSettingsTab === 'security' && (
                <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-6 sm:p-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
                  <div className="text-center mb-8 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-center gap-3">
                    <ShieldCheck className="w-6 h-6 text-[#09152B] dark:text-emerald-400" />
                    <h2 className="text-xl sm:text-2xl font-black font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                      الأمان والوصول
                    </h2>
                  </div>

                  <form onSubmit={handleSaveSecurity} className="space-y-8">
                    {/* Password Change Section */}
                    <div className="space-y-5">
                      <h3 className="text-base font-bold text-[#09152B] dark:text-[#F8FAFC] font-cairo flex items-center gap-2">
                        <Lock className="w-4 h-4 text-slate-400" />
                        تغيير كلمة المرور
                      </h3>
                      
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-cairo text-right">
                          كلمة المرور الحالية
                        </label>
                        <input
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all font-jakarta tabular-nums"
                          dir="ltr"
                        />
                      </div>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-cairo text-right">
                            كلمة المرور الجديدة
                          </label>
                          <input
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all font-jakarta tabular-nums"
                            dir="ltr"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-cairo text-right">
                            تأكيد كلمة المرور الجديدة
                          </label>
                          <input
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all font-jakarta tabular-nums"
                            dir="ltr"
                          />
                        </div>
                      </div>

                      {/* Submit Password Button */}
                      <div className="pt-1 flex justify-start">
                        <button
                          type="submit"
                          disabled={isSavingSecurity}
                          className="inline-flex items-center justify-center gap-2 bg-[#09152B] hover:bg-[#0c2b5e] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-7 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all duration-200 shadow-xs cursor-pointer disabled:opacity-60 font-cairo"
                        >
                          {isSavingSecurity && <Loader2 className="w-4 h-4 animate-spin" />}
                          <span>{isSavingSecurity ? 'جاري التحديث...' : 'تغيير كلمة المرور'}</span>
                        </button>
                      </div>
                    </div>

                    <hr className="border-slate-100 dark:border-slate-800" />

                    {/* Email Change OTP Section */}
                    <div className="space-y-4">
                      <h3 className="text-base font-bold text-[#09152B] dark:text-[#F8FAFC] font-cairo flex items-center gap-2">
                        <Mail className="w-4 h-4 text-slate-400" />
                        تغيير البريد الإلكتروني
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-cairo">
                        البريد الحالي: <span className="font-jakarta font-bold text-slate-700 dark:text-slate-200" dir="ltr">{profile.email || '—'}</span>
                      </p>

                      <div className="flex flex-col sm:flex-row gap-3">
                        <input
                          type="email"
                          value={newEmailInput}
                          onChange={(e) => setNewEmailInput(e.target.value)}
                          placeholder="أدخل البريد الإلكتروني الجديد..."
                          disabled={isEmailOtpSent}
                          className="flex-1 bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-[#09152B] focus:ring-1 focus:ring-[#09152B] dark:focus:ring-emerald-500 transition-all font-jakarta disabled:opacity-60"
                          dir="ltr"
                        />
                        {!isEmailOtpSent ? (
                          <button
                            type="button"
                            onClick={handleRequestEmailOtp}
                            disabled={isRequestingEmailOtp}
                            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-60 font-cairo shrink-0"
                          >
                            {isRequestingEmailOtp && <Loader2 className="w-4 h-4 animate-spin" />}
                            <span>{isRequestingEmailOtp ? 'جاري الإرسال...' : 'إرسال رمز التحقق'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setIsEmailOtpSent(false);
                              setEmailOtpInput('');
                            }}
                            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer font-cairo shrink-0"
                          >
                            تغيير البريد
                          </button>
                        )}
                      </div>

                      {isEmailOtpSent && (
                        <div className="flex flex-col sm:flex-row gap-3 pt-1">
                          <input
                            type="text"
                            value={emailOtpInput}
                            onChange={(e) => setEmailOtpInput(e.target.value)}
                            placeholder="أدخل رمز التحقق (OTP)..."
                            className="flex-1 bg-slate-50 dark:bg-[#0B0F19] border border-emerald-500/40 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 outline-none focus:ring-1 focus:ring-emerald-500 transition-all font-jakarta tabular-nums"
                            dir="ltr"
                          />
                          <button
                            type="button"
                            onClick={handleVerifyEmailOtp}
                            disabled={isVerifyingEmailOtp}
                            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#09152B] hover:bg-[#0c2b5e] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-60 font-cairo shrink-0"
                          >
                            {isVerifyingEmailOtp && <Loader2 className="w-4 h-4 animate-spin" />}
                            <span>{isVerifyingEmailOtp ? 'جاري التحقق...' : 'تأكيد وتحديث البريد'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <hr className="border-slate-100 dark:border-slate-800" />

                    {/* Real Two-Factor Authentication (2FA) Section */}
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-[#09152B] dark:text-[#F8FAFC] font-cairo flex items-center gap-2">
                          <Smartphone className="w-4 h-4 text-slate-400" />
                          <span>التحقق بخطوتين (2FA)</span>
                        </h3>

                        <div className="flex items-center gap-2">
                          {isLoadingSecurityStatus && (
                            <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                          )}
                          {securityStatus.twoFactorEnabled ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>مفعّل</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              <span>غير مفعّل</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Status Summary Card */}
                      <div className="p-4 sm:p-5 bg-slate-50/80 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-2xl space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="text-right space-y-1">
                            <h4 className="text-sm font-bold text-[#09152B] dark:text-[#F8FAFC] font-cairo">
                              {securityStatus.twoFactorEnabled
                                ? 'حسابك محمي بتطبيق المصادقة (Authenticator)'
                                : 'تأمين حسابك عبر تطبيق المصادقة'}
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium font-cairo">
                              {securityStatus.twoFactorEnabled
                                ? `رموز الاسترداد المتبقية: ${securityStatus.recoveryCodesRemaining} رموز`
                                : 'استخدم Google Authenticator أو Microsoft Authenticator أو Authy لإضافة طبقة حماية إضافية عند تسجيل الدخول.'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {!securityStatus.twoFactorEnabled ? (
                              !setupInfo && (
                                <button
                                  type="button"
                                  onClick={handleStart2faSetup}
                                  disabled={isSettingUp2fa}
                                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-60 font-cairo"
                                >
                                  {isSettingUp2fa && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                  <span>{isSettingUp2fa ? 'جاري التجهيز...' : 'تفعيل التحقق بخطوتين'}</span>
                                </button>
                              )
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowRegenerateConfirm(true);
                                    setShowDisable2faForm(false);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer font-cairo"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>إعادة توليد رموز الاسترداد</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDisable2faForm(!showDisable2faForm);
                                    setShowRegenerateConfirm(false);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold text-xs transition-colors cursor-pointer font-cairo"
                                >
                                  <span>تعطيل 2FA</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Step 1 & 2: Setup Authenticator QR + Verify */}
                        {setupInfo && !securityStatus.twoFactorEnabled && (
                          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                              <div className="md:col-span-5 flex justify-center">
                                <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
                                  {setupInfo.qrCodeImageBase64 ? (
                                    <img
                                      src={
                                        setupInfo.qrCodeImageBase64.startsWith('data:')
                                          ? setupInfo.qrCodeImageBase64
                                          : `data:image/png;base64,${setupInfo.qrCodeImageBase64}`
                                      }
                                      alt="2FA QR Code"
                                      className="w-40 h-40 object-contain"
                                    />
                                  ) : (
                                    <QRCodeSVG value={setupInfo.authenticatorUri} size={160} level="M" />
                                  )}
                                </div>
                              </div>

                              <div className="md:col-span-7 space-y-3 text-right">
                                <p className="text-xs font-bold text-[#09152B] dark:text-white font-cairo">
                                  1. امسح رمز QR عبر تطبيق المصادقة أو انسخ المفتاح يدوياً:
                                </p>

                                {setupInfo.sharedKey && (
                                  <div className="flex items-center gap-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                                    <code className="flex-1 text-xs font-jakarta font-bold text-emerald-700 dark:text-emerald-400 break-all" dir="ltr">
                                      {setupInfo.sharedKey}
                                    </code>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(setupInfo.sharedKey);
                                        showToast('تم نسخ مفتاح الإعداد بنجاح');
                                      }}
                                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                                      title="نسخ المفتاح"
                                    >
                                      <Copy className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}

                                <p className="text-xs font-bold text-[#09152B] dark:text-white font-cairo pt-1">
                                  2. أدخل الرمز المكون من 6 أرقام من التطبيق للتأكيد:
                                </p>

                                <div className="flex flex-col sm:flex-row gap-2.5">
                                  <input
                                    type="text"
                                    value={verify2faCode}
                                    onChange={(e) => setVerify2faCode(e.target.value)}
                                    placeholder="123456"
                                    className="flex-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2 text-sm text-center font-jakarta font-bold tracking-widest outline-none focus:border-emerald-500"
                                    dir="ltr"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleVerify2faSetup}
                                    disabled={isVerifying2fa}
                                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60 font-cairo"
                                  >
                                    {isVerifying2fa && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>{isVerifying2fa ? 'جاري التفعيل...' : 'تأكيد وتفعيل'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSetupInfo(null);
                                      setVerify2faCode('');
                                    }}
                                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer font-cairo"
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Regenerate Recovery Codes Confirmation */}
                        {showRegenerateConfirm && (
                          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 bg-amber-50/60 dark:bg-amber-950/20 p-4 rounded-xl border border-amber-200/70 dark:border-amber-800/40">
                            <p className="text-xs font-bold text-amber-800 dark:text-amber-300 font-cairo">
                              ⚠️ تنبيه: إعادة توليد رموز الاسترداد سيُلغي جميع الرموز السابقة ولن تعد صالحة للاستخدام. هل تريد المتابعة؟
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={handleRegenerateRecoveryCodes}
                                disabled={isRegeneratingCodes}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60 font-cairo"
                              >
                                {isRegeneratingCodes && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                <span>{isRegeneratingCodes ? 'جاري التوليد...' : 'نعم، ولّد رموزاً جديدة'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowRegenerateConfirm(false)}
                                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer font-cairo"
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        )}

                        {/* One-Time Display of Newly Generated Recovery Codes */}
                        {generatedRecoveryCodes && generatedRecoveryCodes.length > 0 && (
                          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 rounded-xl border border-emerald-200/70 dark:border-emerald-800/40">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 font-cairo flex items-center gap-1.5">
                                <KeyRound className="w-4 h-4" />
                                <span>رموز الاسترداد الجديدة (تُعرض مرة واحدة فقط — احفظها بأمان)</span>
                              </p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(generatedRecoveryCodes.join('\n'));
                                    showToast('تم نسخ جميع رموز الاسترداد');
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>نسخ الكل</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadRecoveryCodes(generatedRecoveryCodes)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>تحميل (.txt)</span>
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" dir="ltr">
                              {generatedRecoveryCodes.map((rc) => (
                                <code
                                  key={rc}
                                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-xs font-jakarta font-bold text-center text-[#09152B] dark:text-emerald-300"
                                >
                                  {rc}
                                </code>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Disable 2FA Form */}
                        {showDisable2faForm && securityStatus.twoFactorEnabled && (
                          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4 bg-rose-50/40 dark:bg-rose-950/20 p-4 rounded-xl border border-rose-200/70 dark:border-rose-800/40">
                            <p className="text-xs font-bold text-rose-700 dark:text-rose-300 font-cairo">
                              لتعطيل التحقق بخطوتين، أدخل كلمة المرور الحالية مع رمز تطبيق المصادقة أو رمز الاسترداد:
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1 font-cairo">
                                  كلمة المرور الحالية
                                </label>
                                <input
                                  type="password"
                                  value={disablePassword}
                                  onChange={(e) => setDisablePassword(e.target.value)}
                                  placeholder="••••••••"
                                  className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-jakarta outline-none"
                                  dir="ltr"
                                />
                              </div>

                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 font-cairo">
                                    {disableMethod === 'code' ? 'رمز تطبيق المصادقة' : 'رمز الاسترداد'}
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDisableMethod(disableMethod === 'code' ? 'recovery' : 'code');
                                      setDisableVerificationCode('');
                                    }}
                                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                  >
                                    {disableMethod === 'code' ? 'استخدام رمز الاسترداد' : 'استخدام رمز التطبيق'}
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  value={disableVerificationCode}
                                  onChange={(e) => setDisableVerificationCode(e.target.value)}
                                  placeholder={disableMethod === 'code' ? '123456' : 'ABCD-EFGH-IJKL'}
                                  className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-jakarta outline-none"
                                  dir="ltr"
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={handleDisable2fa}
                                disabled={isDisabling2fa}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60 font-cairo"
                              >
                                {isDisabling2fa && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                <span>{isDisabling2fa ? 'جاري التعطيل...' : 'تأكيد تعطيل 2FA'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowDisable2faForm(false);
                                  setDisablePassword('');
                                  setDisableVerificationCode('');
                                }}
                                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer font-cairo"
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </form>
                </div>
              )}

              {/* Tab 4: System Preferences */}
              {activeSettingsTab === 'preferences' && (
                <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-6 sm:p-8 animate-in fade-in slide-in-from-bottom-2 duration-300 transition-colors">
                  <div className="text-center mb-8 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-center gap-3">
                    <SlidersHorizontal className="w-6 h-6 text-[#09152B] dark:text-emerald-400" />
                    <h2 className="text-xl sm:text-2xl font-black font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                      تفضيلات النظام
                    </h2>
                  </div>

                  <div className="space-y-8">
                    {/* Language Selection */}
                    <div className="space-y-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 shadow-2xs transition-colors">
                          <Globe className="w-5 h-5 stroke-[2.2]" />
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-[#09152B] dark:text-[#F8FAFC] font-cairo">لغة العرض</h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-cairo mt-0.5">اختر اللغة المفضلة لواجهة المستخدم</p>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                        <button
                          type="button"
                          onClick={() => setLanguage('ar')}
                          className={`relative flex items-center gap-4 p-4 rounded-2xl border-2 transition-all duration-200 cursor-pointer group ${
                            language === 'ar' 
                              ? 'border-[#09152B] dark:border-emerald-500 bg-slate-50 dark:bg-[#0B0F19] shadow-xs' 
                              : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            language === 'ar' ? 'border-[#09152B] bg-[#09152B] dark:border-emerald-500 dark:bg-emerald-500' : 'border-slate-300 dark:border-slate-600 group-hover:border-slate-400 dark:group-hover:border-slate-500'
                          }`}>
                            {language === 'ar' && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                          </div>
                          <div className="flex flex-col flex-1 text-start">
                            <span className="font-bold font-cairo text-[#09152B] dark:text-[#F8FAFC] text-sm">العربية</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-jakarta mt-0.5">Arabic</span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setLanguage('en')}
                          className={`relative flex items-center gap-4 p-4 rounded-2xl border-2 transition-all duration-200 cursor-pointer group ${
                            language === 'en' 
                              ? 'border-[#09152B] dark:border-emerald-500 bg-slate-50 dark:bg-[#0B0F19] shadow-xs' 
                              : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            language === 'en' ? 'border-[#09152B] bg-[#09152B] dark:border-emerald-500 dark:bg-emerald-500' : 'border-slate-300 dark:border-slate-600 group-hover:border-slate-400 dark:group-hover:border-slate-500'
                          }`}>
                            {language === 'en' && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                          </div>
                          <div className="flex flex-col flex-1 text-start">
                            <span className="font-bold font-jakarta text-[#09152B] dark:text-[#F8FAFC] text-sm">English</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-cairo mt-0.5">الإنجليزية</span>
                          </div>
                        </button>
                      </div>
                    </div>

                    <hr className="border-slate-100 dark:border-slate-800" />

                    {/* Theme Selection */}
                    <div className="space-y-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 shadow-2xs transition-colors">
                          <Monitor className="w-5 h-5 stroke-[2.2]" />
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-[#09152B] dark:text-[#F8FAFC] font-cairo">المظهر</h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-cairo mt-0.5">اختر الوضع الليلي أو النهاري للنظام</p>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                        {/* Light Mode */}
                        <button
                          type="button"
                          onClick={() => setTheme('light')}
                          className={`relative flex flex-col items-center justify-center gap-3 p-5 rounded-2xl border-2 transition-all duration-200 cursor-pointer group ${
                            theme === 'light' 
                              ? 'border-[#09152B] dark:border-emerald-500 bg-slate-50 dark:bg-[#0B0F19] shadow-xs' 
                              : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                            theme === 'light' ? 'bg-[#09152B] text-white shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-slate-200 dark:group-hover:bg-slate-700 group-hover:text-slate-700 dark:text-slate-300'
                          }`}>
                            <Sun className="w-6 h-6 stroke-[2]" />
                          </div>
                          <span className={`font-bold font-cairo text-sm transition-colors ${theme === 'light' ? 'text-[#09152B] dark:text-[#F8FAFC]' : 'text-slate-700 dark:text-slate-300'}`}>الوضع النهاري</span>
                          {theme === 'light' && (
                            <div className="absolute top-3 right-3">
                              <Check className="w-4 h-4 text-[#09152B] dark:text-emerald-400 stroke-[3]" />
                            </div>
                          )}
                        </button>

                        {/* Dark Mode */}
                        <button
                          type="button"
                          onClick={() => setTheme('dark')}
                          className={`relative flex flex-col items-center justify-center gap-3 p-5 rounded-2xl border-2 transition-all duration-200 cursor-pointer group ${
                            theme === 'dark' 
                              ? 'border-[#09152B] dark:border-emerald-500 bg-slate-50 dark:bg-[#0B0F19] shadow-xs' 
                              : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                            theme === 'dark' ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-slate-200 dark:group-hover:bg-slate-700 group-hover:text-slate-700 dark:text-slate-300'
                          }`}>
                            <Moon className="w-6 h-6 stroke-[2]" />
                          </div>
                          <span className={`font-bold font-cairo text-sm transition-colors ${theme === 'dark' ? 'text-white dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`}>الوضع الليلي</span>
                          {theme === 'dark' && (
                            <div className="absolute top-3 right-3">
                              <Check className="w-4 h-4 text-emerald-500 stroke-[3]" />
                            </div>
                          )}
                        </button>

                        {/* System Mode */}
                        <button
                          type="button"
                          onClick={() => setTheme('system')}
                          className={`relative flex flex-col items-center justify-center gap-3 p-5 rounded-2xl border-2 transition-all duration-200 cursor-pointer group ${
                            theme === 'system' 
                              ? 'border-[#09152B] dark:border-emerald-500 bg-slate-50 dark:bg-[#0B0F19] shadow-xs' 
                              : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                            theme === 'system' ? 'bg-[#09152B] dark:bg-emerald-600 text-white shadow-md' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-slate-200 dark:group-hover:bg-slate-700 group-hover:text-slate-700 dark:text-slate-300'
                          }`}>
                            <Monitor className="w-6 h-6 stroke-[2]" />
                          </div>
                          <span className={`font-bold font-cairo text-sm transition-colors ${theme === 'system' ? 'text-[#09152B] dark:text-[#F8FAFC]' : 'text-slate-700 dark:text-slate-300'}`}>حسب النظام</span>
                          {theme === 'system' && (
                            <div className="absolute top-3 right-3">
                              <Check className="w-4 h-4 text-[#09152B] dark:text-emerald-400 stroke-[3]" />
                            </div>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Submit Button */}
                    <div className="pt-2 flex justify-start">
                      <button
                        type="button"
                        onClick={handleSavePreferences}
                        className="inline-flex items-center justify-center gap-2 bg-[#09152B] hover:bg-[#0c2b5e] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-7 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all duration-200 shadow-xs cursor-pointer font-cairo"
                      >
                        <span>حفظ التفضيلات</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Section in visual layout (4 cols in desktop): Profile Box, Plan Card, Tabs */}
            <div className="lg:col-span-4 space-y-5 order-1 lg:order-2">
              {/* Box 1: Merchant Profile Card with Avatar & Edit Button */}
              <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 flex items-center justify-between">
                {/* Organization & Manager Info (Right in RTL) */}
                <div className="text-right">
                  <h2 className="text-base font-black font-cairo text-[#09152B] dark:text-[#F8FAFC] leading-tight">
                    {profile.businessName || 'مؤسسة الأفق التجاري'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium font-cairo mt-1">
                    {profile.fullName || 'أحمد محمد'}
                  </p>
                </div>

                {/* Avatar with Edit Pencil (Left in RTL) */}
                <div className="relative shrink-0">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden ring-2 ring-slate-100 dark:ring-slate-800 shadow-xs bg-[#09152B] dark:bg-emerald-600 text-white flex items-center justify-center font-black text-xl font-cairo">
                    {avatarPreview && !avatarPreview.includes('merchant-avatar') ? (
                      <img
                        src={avatarPreview}
                        alt={profile.fullName}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <span>{profile.fullName?.trim()?.charAt(0) || 'ت'}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute -bottom-1.5 -right-1.5 w-7 h-7 bg-[#09152B] dark:bg-emerald-600 text-white rounded-full flex items-center justify-center ring-2 ring-white dark:ring-slate-900 hover:bg-[#0c2b5e] transition-colors shadow-xs cursor-pointer"
                    title="تغيير الصورة الشخصية"
                    aria-label="تغيير الصورة الشخصية"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Box 2: Current Subscription Card */}
              <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 space-y-4">
                {/* Plan Title & Icon */}
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 bg-blue-50/60 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-800/40 rounded-xl flex items-center justify-center text-blue-600 dark:text-blue-400 shadow-2xs">
                    <Award className="w-5 h-5 stroke-[2.2]" />
                  </div>

                  <div className="text-right">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 font-cairo block">
                      الباقة الحالية
                    </span>
                    <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 font-cairo">
                      باقة الأعمال (نشط)
                    </span>
                  </div>
                </div>

                {/* Renewal & Customers Info */}
                <div className="flex items-center justify-between pt-3.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div className="text-right">
                    <span className="text-[11px] text-slate-400 font-medium font-cairo block mb-1">
                      العملاء المتبقين
                    </span>
                    <span className="font-bold text-[#09152B] dark:text-[#F8FAFC] font-cairo text-xs sm:text-sm">
                      غير محدود
                    </span>
                  </div>

                  <div className="text-left">
                    <span className="text-[11px] text-slate-400 font-medium font-cairo block mb-1">
                      تاريخ التجديد
                    </span>
                    <span className="font-bold text-[#09152B] dark:text-[#F8FAFC] font-jakarta tabular-nums text-xs sm:text-sm">
                      17 سبتمبر 2026
                    </span>
                  </div>
                </div>

                {/* Upgrade Button */}
                <button
                  type="button"
                  onClick={() => navigate(PATHS.SUBSCRIPTIONS)}
                  className="w-full bg-[#09152B] hover:bg-[#0c2b5e] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors duration-200 shadow-xs cursor-pointer font-cairo"
                >
                  ترقية الباقة
                </button>
              </div>

              {/* Box 3: Navigation Tabs List */}
              <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                {/* Tab 1: الملف الشخصي */}
                <button
                  type="button"
                  onClick={() => setActiveSettingsTab('profile')}
                  className={`w-full flex items-center justify-between px-5 py-3.5 text-xs sm:text-sm transition-all duration-150 cursor-pointer font-cairo ${
                    activeSettingsTab === 'profile'
                      ? 'bg-slate-100 dark:bg-slate-800/80 text-[#09152B] dark:text-[#F8FAFC] font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 font-medium'
                  }`}
                >
                  <ChevronLeft
                    className={`w-4 h-4 ${
                      activeSettingsTab === 'profile' ? 'text-[#09152B] dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <div className="flex items-center gap-3">
                    <span>الملف الشخصي</span>
                    <User className="w-4 h-4" />
                  </div>
                </button>

                {/* Tab 2: ربط Telegram */}
                <button
                  type="button"
                  onClick={() => setActiveSettingsTab('telegram')}
                  className={`w-full flex items-center justify-between px-5 py-3.5 text-xs sm:text-sm transition-all duration-150 cursor-pointer font-cairo ${
                    activeSettingsTab === 'telegram' || activeSettingsTab === 'whatsapp'
                      ? 'bg-slate-100 dark:bg-slate-800/80 text-[#09152B] dark:text-[#F8FAFC] font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 font-medium'
                  }`}
                >
                  <ChevronLeft
                    className={`w-4 h-4 ${
                      activeSettingsTab === 'telegram' || activeSettingsTab === 'whatsapp' ? 'text-[#09152B] dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <div className="flex items-center gap-3">
                    <span>ربط Telegram</span>
                    <svg className="w-4 h-4 text-[#2AABEE]" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.46.93-4.12 2.73-.39.26-.74.39-1.06.38-.35-.01-1.02-.2-1.52-.36-.62-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .24z" />
                    </svg>
                  </div>
                </button>

                {/* Tab 3: الأمان والوصول */}
                <button
                  type="button"
                  onClick={() => setActiveSettingsTab('security')}
                  className={`w-full flex items-center justify-between px-5 py-3.5 text-xs sm:text-sm transition-all duration-150 cursor-pointer font-cairo ${
                    activeSettingsTab === 'security'
                      ? 'bg-slate-100 dark:bg-slate-800/80 text-[#09152B] dark:text-[#F8FAFC] font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 font-medium'
                  }`}
                >
                  <ChevronLeft
                    className={`w-4 h-4 ${
                      activeSettingsTab === 'security' ? 'text-[#09152B] dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <div className="flex items-center gap-3">
                    <span>الأمان والوصول</span>
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                </button>

                {/* Tab 4: تفضيلات النظام */}
                <button
                  type="button"
                  onClick={() => setActiveSettingsTab('preferences')}
                  className={`w-full flex items-center justify-between px-5 py-3.5 text-xs sm:text-sm transition-all duration-150 cursor-pointer font-cairo ${
                    activeSettingsTab === 'preferences'
                      ? 'bg-slate-100 dark:bg-slate-800/80 text-[#09152B] dark:text-[#F8FAFC] font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 font-medium'
                  }`}
                >
                  <ChevronLeft
                    className={`w-4 h-4 ${
                      activeSettingsTab === 'preferences' ? 'text-[#09152B] dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <div className="flex items-center gap-3">
                    <span>تفضيلات النظام</span>
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Telegram Link Modal */}
      {isTelegramModalOpen && (
        <TelegramLinkModal
          key={`telegram-merchant-modal-${isTelegramLinked ? 'linked' : 'unlinked'}`}
          isOpen={true}
          onClose={() => setIsTelegramModalOpen(false)}
          customerName={profile.fullName || profile.businessName}
          customerPhone={profile.phoneNumber}
          mode={isTelegramLinked ? 'regenerate' : 'generate'}
          linkType="Merchant"
          sendViaWhatsApp={sendTelegramViaWhatsApp}
          onLinked={() => {
            localStorage.setItem('watheq_merchant_telegram_linked', 'true');
            setIsTelegramLinked(true);
          }}
        />
      )}

      {/* Telegram Unlink Confirmation Modal */}
      {showUnlinkConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-200" dir="rtl">
          <div className="bg-white dark:bg-[#111827] rounded-2xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-slate-200/80 dark:border-slate-800 text-center animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200/60 dark:border-rose-800/40 flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-7 h-7" />
            </div>

            <h3 className="text-xl font-black font-cairo text-[#09152B] dark:text-[#F8FAFC] mb-2">
              إلغاء ربط Telegram
            </h3>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-6 font-cairo">
              هل أنت متأكد من فك ربط حساب Telegram لمتجرك؟ سيتم إيقاف استلام التنبيهات والإشعارات الفورية عبر الحساب الحالي.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={confirmUnlinkTelegram}
                disabled={isUnlinkingTelegram}
                className="w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold bg-rose-600 hover:bg-rose-700 text-white transition-all duration-200 active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed font-cairo"
              >
                {isUnlinkingTelegram ? 'جارٍ الإلغاء...' : 'نعم، إلغاء الربط'}
              </button>

              <button
                type="button"
                onClick={() => setShowUnlinkConfirm(false)}
                disabled={isUnlinkingTelegram}
                className="w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-all duration-200 active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed font-cairo"
              >
                تراجع
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
