import { useState, useEffect } from 'react';
import type { FC } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  X,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  CreditCard,
  Building2,
  Sparkles,
  Loader2,
  RefreshCw,
  Award,
  AlertCircle,
  PackageSearch,
} from 'lucide-react';
import { Sidebar } from '../dashboard/Sidebar';
import { Header } from '../dashboard/Header';
import { PATHS } from '../../routes/paths';
import { getSubscriptionPlans, createCheckout } from '../../services/subscriptionService';
import type { SubscriptionPlan } from '../../types/subscription';
import { Toast } from '../ui/Toast';

export const SubscriptionsScreen: FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Plans data state from API
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isFromApi, setIsFromApi] = useState<boolean>(false);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState<number>(0);

  // Checkout Modal State
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<
    'mada' | 'visa' | 'apple_pay' | 'stc_pay'
  >('mada');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [checkoutRedirecting, setCheckoutRedirecting] = useState(false);

  // Derive initial toast feedback lazily from search params without cascading effect
  const [toastMessage, setToastMessage] = useState<string | null>(() => {
    const status = searchParams.get('status');
    if (status === 'success') {
      return 'تمت عملية الاشتراك والدفع بنجاح! تم ترقية باقتك.';
    }
    if (status === 'cancelled') {
      return 'تم إلغاء عملية الدفع. يمكنك إعادة المحاولة في أي وقت.';
    }
    return null;
  });

  const triggerRefresh = (showRefreshIndicator = false) => {
    if (showRefreshIndicator) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setRefreshCounter((c) => c + 1);
  };

  useEffect(() => {
    let isMounted = true;

    getSubscriptionPlans()
      .then((result) => {
        if (!isMounted) return;
        setPlans(result.plans);
        setIsFromApi(result.fromApi);
        setStatusCode(result.status);
        setErrorMessage(result.error || null);
      })
      .catch(() => {
        if (!isMounted) return;
        setPlans([]);
        setStatusCode(500);
        setErrorMessage('حدث خطأ غير متوقع أثناء محاولة الاتصال بخادم الاشتراكات.');
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [refreshCounter]);

  // Clean URL search parameters after reading status
  useEffect(() => {
    if (searchParams.has('status')) {
      const next = new URLSearchParams(searchParams);
      next.delete('status');
      next.delete('session_id');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleOpenPlanModal = (plan: SubscriptionPlan) => {
    setSelectedPlan(plan);
    setIsSuccess(false);
    setCheckoutRedirecting(false);
  };

  const handleClosePlanModal = () => {
    setSelectedPlan(null);
    setIsProcessing(false);
    setIsSuccess(false);
    setCheckoutRedirecting(false);
  };

  const handleConfirmSubscription = async () => {
    if (!selectedPlan) return;
    setIsProcessing(true);

    const baseUrl = window.location.origin;
    const successUrl = `${baseUrl}/subscriptions?status=success`;
    const cancelUrl = `${baseUrl}/subscriptions?status=cancelled`;

    const result = await createCheckout({
      planId: Number(selectedPlan.id),
      successUrl,
      cancelUrl,
    });

    if (result.success) {
      if (result.checkoutUrl) {
        setCheckoutRedirecting(true);
        // Smooth redirect to payment gateway URL
        window.location.href = result.checkoutUrl;
        return;
      }

      setIsProcessing(false);
      setIsSuccess(true);
      setTimeout(() => {
        setIsSuccess(false);
        setSelectedPlan(null);
        triggerRefresh();
      }, 2000);
    } else {
      setIsProcessing(false);
      setToastMessage(result.error || 'تعذر إتمام طلب الاشتراك. يرجى المحاولة لاحقاً.');
    }
  };

  // Dynamic Comparison Table data derived from current plans
  const comparisonRows = [
    {
      feature: 'عدد العملاء',
      values: plans.map((p) =>
        p.maxCustomers
          ? p.maxCustomers >= 99999
            ? 'غير محدود'
            : String(p.maxCustomers)
          : 'غير محدود'
      ),
    },
    {
      feature: 'تنبيهات واتساب',
      values: plans.map((p) => {
        if (!p.maxWhatsAppMessages || p.maxWhatsAppMessages <= 0) return false;
        if (p.maxWhatsAppMessages >= 99999) return 'غير محدود';
        return `${p.maxWhatsAppMessages} رسالة`;
      }),
    },
    {
      feature: 'توثيق الديون الشهرية',
      values: plans.map((p) =>
        p.maxDebtsPerMonth
          ? p.maxDebtsPerMonth >= 99999
            ? 'غير محدود'
            : `${p.maxDebtsPerMonth} دين`
          : 'غير محدود'
      ),
    },
    {
      feature: 'التقارير المالية',
      values: plans.map((_, idx) =>
        idx === 0
          ? 'أساسية'
          : idx === plans.length - 1 && plans.length > 2
          ? 'تحليلية كاملة'
          : 'متقدمة'
      ),
    },
    {
      feature: 'الدعم الفني',
      values: plans.map((_, idx) =>
        idx === 0
          ? 'عبر الإيميل'
          : idx === plans.length - 1 && plans.length > 2
          ? 'مدير حساب خاص'
          : 'واتساب + هاتف'
      ),
    },
  ];

  return (
    <div
      className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 flex font-cairo antialiased"
      dir="rtl"
    >
      {/* Sidebar */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        activeTab="subscriptions"
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:mr-72 transition-all duration-300">
        {/* Top Header */}
        <Header
          onMenuClick={() => setIsSidebarOpen(true)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-10 max-w-7xl w-full mx-auto">
          {/* Hero Section */}
          <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12 relative">
            <div className="flex items-center justify-center gap-2 mb-3">
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold font-cairo text-[#09152B] dark:text-[#F8FAFC] tracking-tight">
                اختر الخطة المناسبة لنمو أعمالك
              </h1>
              <button
                type="button"
                onClick={() => triggerRefresh(true)}
                disabled={isRefreshing || isLoading}
                title="تحديث الباقات من الخادم"
                className="p-1.5 rounded-lg text-slate-400 hover:text-[#09152B] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#09152B] dark:text-[#F8FAFC]' : ''}`}
                />
              </button>
            </div>
            <p className="text-slate-500 dark:text-slate-400 text-sm sm:text-base font-medium">
              خطط مرنة ومصممة لتلبية احتياجات التجار والمؤسسات باختلاف أحجامها.
            </p>

            {isFromApi && plans.length > 0 && (
              <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-100">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>تم تحديث الباقات مباشرة من الخادم</span>
              </div>
            )}
          </div>

          {/* Loading Skeletons */}
          {isLoading && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 items-stretch mb-16 max-w-6xl mx-auto">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 animate-pulse flex flex-col justify-between h-96 shadow-xs"
                >
                  <div className="space-y-4">
                    <div className="h-6 bg-slate-200 rounded-full w-24 mx-auto" />
                    <div className="h-10 bg-slate-200 rounded-xl w-36 mx-auto" />
                    <div className="h-4 bg-slate-100 dark:bg-slate-700 rounded-lg w-48 mx-auto" />
                    <div className="h-px bg-slate-100 dark:bg-slate-700 my-4" />
                    <div className="space-y-3">
                      <div className="h-4 bg-slate-100 dark:bg-slate-700 rounded-lg w-full" />
                      <div className="h-4 bg-slate-100 dark:bg-slate-700 rounded-lg w-5/6" />
                      <div className="h-4 bg-slate-100 dark:bg-slate-700 rounded-lg w-4/6" />
                      <div className="h-4 bg-slate-100 dark:bg-slate-700 rounded-lg w-3/4" />
                    </div>
                  </div>
                  <div className="h-12 bg-slate-200 rounded-xl w-full" />
                </div>
              ))}
            </div>
          )}

          {/* 404 / Empty / Error State when no plans are in the database */}
          {!isLoading && plans.length === 0 && (
            <div className="max-w-2xl mx-auto my-8 text-center bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-8 sm:p-12 shadow-xs space-y-5">
              <div
                className={`w-20 h-20 rounded-3xl flex items-center justify-center mx-auto shadow-inner ${
                  statusCode === 404
                    ? 'bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-600'
                    : 'bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/50 text-rose-600'
                }`}
              >
                {statusCode === 404 ? (
                  <PackageSearch className="w-10 h-10 stroke-[1.8]" />
                ) : (
                  <AlertCircle className="w-10 h-10 stroke-[1.8]" />
                )}
              </div>

              <div className="space-y-2">
                <span
                  className={`inline-block px-3 py-1 rounded-full text-xs font-bold font-jakarta tabular-nums ${
                    statusCode === 404
                      ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {statusCode ? `HTTP ${statusCode}` : 'خطأ'}
                </span>

                <h2 className="text-xl sm:text-2xl font-black font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                  {statusCode === 404
                    ? 'لا توجد باقات اشتراك مضافة (404 Not Found)'
                    : 'تعذر تحميل باقات الاشتراك'}
                </h2>

                <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  {errorMessage ||
                    'لم يتم العثور على أي باقات اشتراك مسجلة على الخادم حالياً. بمجرد إضافة الباقات إلى قاعدة البيانات ستظهر هنا تلقائياً.'}
                </p>
              </div>

              <div className="pt-2 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => triggerRefresh(true)}
                  disabled={isRefreshing}
                  className="bg-[#09152B] hover:bg-[#15233c] text-white px-6 py-3 rounded-xl font-bold text-sm flex items-center gap-2 shadow-xs transition-all cursor-pointer active:scale-98"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                  />
                  <span>إعادة الفحص الآن</span>
                </button>
              </div>
            </div>
          )}

          {/* Pricing Cards Grid (when plans exist) */}
          {!isLoading && plans.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 items-stretch mb-16 max-w-6xl mx-auto">
              {plans.map((plan) => {
                const isDark = plan.isPopular;

                return (
                  <div
                    key={plan.id}
                    className={`relative rounded-3xl transition-all duration-300 flex flex-col justify-between p-6 sm:p-8 ${
                      isDark
                        ? 'bg-[#09152B] dark:bg-[#111827] text-white border border-emerald-500/30 shadow-xl ring-2 ring-emerald-500/20 md:-translate-y-3 z-10'
                        : 'bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md hover:-translate-y-1'
                    }`}
                  >
                    <div>
                      {/* Badges Header */}
                      <div className="flex items-center justify-between mb-5">
                        {isDark ? (
                          <>
                            <span className="bg-emerald-600 text-white text-xs font-bold px-3 py-1 rounded-full shadow-xs flex items-center gap-1">
                              <Sparkles className="w-3.5 h-3.5" />
                              الأكثر طلباً
                            </span>
                            <span className="bg-white/10 text-slate-200 text-xs font-medium px-3.5 py-1 rounded-full border border-white/15">
                              {plan.badge}
                            </span>
                          </>
                        ) : (
                          <div className="w-full flex items-center justify-between">
                            <span
                              className={`text-xs font-bold px-4 py-1 rounded-full ${
                                plan.badgeType === 'basic'
                                  ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                                  : 'bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300'
                              }`}
                            >
                              {plan.badge}
                            </span>
                            {plan.isCurrent && (
                              <span className="text-xs font-bold px-3 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1 font-jakarta tabular-nums">
                                <Award className="w-3.5 h-3.5" />
                                باقتك الحالية
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Price & Title */}
                      <div className="text-center mb-4">
                        <div className="flex items-baseline justify-center gap-1.5">
                          <span
                            className={`text-3xl sm:text-4xl font-black font-jakarta tabular-nums ${
                              isDark ? 'text-white' : 'text-[#09152B] dark:text-[#F8FAFC]'
                            }`}
                          >
                            {plan.price}
                          </span>
                          {plan.period && (
                            <span
                              className={`text-sm font-semibold font-jakarta tabular-nums ${
                                isDark ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {plan.period}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-xs sm:text-sm mt-2 font-medium ${
                            isDark ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {plan.description}
                        </p>
                      </div>

                      <div
                        className={`h-px w-full my-6 ${
                          isDark ? 'bg-white/10' : 'bg-slate-100 dark:bg-slate-800'
                        }`}
                      />

                      {/* Features List */}
                      <ul className="space-y-4 mb-8">
                        {plan.features.map((feat, idx) => (
                          <li key={idx} className="flex items-center gap-3">
                            {feat.included ? (
                              <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              </div>
                            ) : (
                              <div className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                                <X className="w-3.5 h-3.5 stroke-[2.5]" />
                              </div>
                            )}
                            <span
                              className={`text-sm ${
                                feat.included
                                  ? isDark
                                    ? 'text-white font-medium'
                                    : 'text-slate-700 dark:text-slate-300 font-medium'
                                  : isDark
                                  ? 'text-slate-400 line-through'
                                  : 'text-slate-400'
                              }`}
                            >
                              {feat.text}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Action Button */}
                    <div>
                      {plan.buttonVariant === 'featured' && (
                        <button
                          type="button"
                          onClick={() => handleOpenPlanModal(plan)}
                          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 rounded-xl shadow-xs transition-all duration-200 cursor-pointer active:scale-98"
                        >
                          {plan.buttonText}
                        </button>
                      )}

                      {plan.buttonVariant === 'outline' && (
                        <button
                          type="button"
                          onClick={() => handleOpenPlanModal(plan)}
                          className="w-full bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-[#09152B] dark:text-[#F8FAFC] border border-slate-300 dark:border-slate-700 font-bold py-3 rounded-xl transition-all duration-200 cursor-pointer active:scale-98"
                        >
                          {plan.buttonText}
                        </button>
                      )}

                      {plan.buttonVariant === 'secondary' && (
                        <button
                          type="button"
                          onClick={() => handleOpenPlanModal(plan)}
                          className="w-full bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-[#09152B] dark:text-[#F8FAFC] border border-slate-200/80 dark:border-slate-800 font-bold py-3 rounded-xl transition-all duration-200 cursor-pointer active:scale-98"
                        >
                          {plan.buttonText}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Comparison Table Section (only if plans exist) */}
          {!isLoading && plans.length > 0 && (
            <div className="max-w-6xl mx-auto mb-14">
              <h2 className="text-xl sm:text-2xl font-bold font-cairo text-[#09152B] dark:text-[#F8FAFC] mb-6 text-center sm:text-right">
                قارن الميزات بالتفصيل
              </h2>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xs">
                <table className="w-full text-right border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-slate-800 divide-x divide-x-reverse divide-slate-100 dark:divide-slate-800">
                      <th className="py-4 px-6 bg-slate-50/80 dark:bg-[#0B0F19]/60 font-bold text-slate-700 dark:text-slate-300 w-1/4">
                        الميزة
                      </th>
                      {plans.map((p) => (
                        <th
                          key={p.id}
                          className={`py-4 px-6 font-bold text-center ${
                            p.isPopular
                              ? 'bg-blue-50/40 dark:bg-blue-950/20 text-[#1e40af] dark:text-blue-300 border-x border-blue-100 dark:border-blue-900/30'
                              : 'bg-slate-50/80 dark:bg-[#0B0F19]/60 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {p.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {comparisonRows.map((row, idx) => (
                      <tr
                        key={idx}
                        className="hover:bg-slate-50/40 dark:hover:bg-slate-800/40 transition-colors divide-x divide-x-reverse divide-slate-100 dark:divide-slate-800/60"
                      >
                        <td className="py-4 px-6 font-semibold text-slate-800 dark:text-slate-200">
                          {row.feature}
                        </td>

                        {row.values.map((val, pIdx) => {
                          const isPop = plans[pIdx]?.isPopular;
                          return (
                            <td
                              key={pIdx}
                              className={`py-4 px-6 text-center font-medium font-jakarta tabular-nums ${
                                isPop
                                  ? 'bg-blue-50/20 dark:bg-blue-950/10 font-semibold text-[#1e40af] dark:text-blue-300 border-x border-blue-100 dark:border-blue-900/30'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {typeof val === 'boolean' ? (
                                val ? (
                                  <Check className="w-5 h-5 text-emerald-600 mx-auto stroke-[2.5]" />
                                ) : (
                                  <X className="w-5 h-5 text-slate-300 dark:text-slate-600 mx-auto stroke-[2.5]" />
                                )
                              ) : (
                                val
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Custom Solutions / Enterprise Banner */}
          <div className="max-w-6xl mx-auto rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xs">
            <div className="text-right space-y-1.5 flex-1">
              <h3 className="text-lg sm:text-xl font-bold font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                هل تحتاج إلى حلول مخصصة لمؤسستك؟
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-medium leading-relaxed">
                نوفر حلولاً مخصصة للشركات الكبيرة مع إمكانية الربط التقني (API) وأنظمة إدارة متعددة الفروع.
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate(PATHS.CONTACT)}
              className="bg-[#09152B] hover:bg-[#15233c] text-white px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base flex items-center gap-2.5 transition-all shadow-xs cursor-pointer shrink-0 active:scale-98"
            >
              <span>تواصل معنا</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        </main>
      </div>

      {/* Subscription Checkout Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#111827] rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200/80 dark:border-slate-800 relative animate-in fade-in zoom-in-95 duration-200">
            {/* Close Button */}
            <button
              type="button"
              onClick={handleClosePlanModal}
              className="absolute left-5 top-5 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {isSuccess ? (
              <div className="text-center py-8 space-y-4">
                <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto shadow-inner animate-bounce">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <h3 className="text-2xl font-bold font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                  تم تفعيل الاشتراك بنجاح!
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  شكراً لاختيارك {selectedPlan.name}. تم تحديث حسابك للاستفادة من جميع الميزات فوراً.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                <div>
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1 rounded-full border border-emerald-500/20">
                    تأكيد الاشتراك
                  </span>
                  <h3 className="text-xl sm:text-2xl font-bold font-cairo text-[#09152B] dark:text-[#F8FAFC] mt-2">
                    الاشتراك في {selectedPlan.name}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {selectedPlan.description}
                  </p>
                </div>

                {/* Plan Summary Box */}
                <div className="bg-slate-50 dark:bg-[#0B0F19]/60 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium block">
                      المبلغ الإجمالي
                    </span>
                    <span className="text-2xl font-extrabold text-[#09152B] dark:text-[#F8FAFC] font-jakarta tabular-nums">
                      {selectedPlan.price}
                    </span>
                    {selectedPlan.period && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 mr-1 font-jakarta tabular-nums">
                        {selectedPlan.period}
                      </span>
                    )}
                  </div>
                  <div className="text-left">
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold bg-white dark:bg-[#111827] px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-slate-800">
                      ضمان استرجاع 14 يوم
                    </span>
                  </div>
                </div>

                {/* Payment Methods (only for paid plans) */}
                {selectedPlan.rawPrice > 0 && (
                  <div className="space-y-2.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      طريقة الدفع
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('mada')}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs font-bold transition-all cursor-pointer ${
                          paymentMethod === 'mada'
                            ? 'border-emerald-500 bg-emerald-50/30 dark:bg-emerald-950/20 text-[#09152B] dark:text-[#F8FAFC]'
                            : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        <span>بطاقة مدى</span>
                        <CreditCard className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('visa')}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs font-bold transition-all cursor-pointer ${
                          paymentMethod === 'visa'
                            ? 'border-emerald-500 bg-emerald-50/30 dark:bg-emerald-950/20 text-[#09152B] dark:text-[#F8FAFC]'
                            : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        <span>فيزا / ماستركارد</span>
                        <CreditCard className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('apple_pay')}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs font-bold transition-all cursor-pointer ${
                          paymentMethod === 'apple_pay'
                            ? 'border-emerald-500 bg-emerald-50/30 dark:bg-emerald-950/20 text-[#09152B] dark:text-[#F8FAFC]'
                            : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        <span>Apple Pay</span>
                        <ShieldCheck className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('stc_pay')}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs font-bold transition-all cursor-pointer ${
                          paymentMethod === 'stc_pay'
                            ? 'border-emerald-500 bg-emerald-50/30 dark:bg-emerald-950/20 text-[#09152B] dark:text-[#F8FAFC]'
                            : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        <span>STC Pay</span>
                        <Building2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Confirm Action Button */}
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={handleConfirmSubscription}
                    className="w-full bg-[#09152B] hover:bg-[#15233c] text-white font-bold py-3.5 rounded-xl shadow-xs transition-all duration-200 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {isProcessing ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>
                          {checkoutRedirecting
                            ? 'جاري التحويل لبوابة الدفع الآمنة...'
                            : 'جاري معالجة الطلب...'}
                        </span>
                      </span>
                    ) : selectedPlan.rawPrice === 0 ? (
                      <span>تأكيد تفعيل الخطة المجانية</span>
                    ) : (
                      <span>إتمام الاشتراك والدفع</span>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      <Toast message={toastMessage} onClose={() => setToastMessage(null)} />
    </div>
  );
};

export default SubscriptionsScreen;
