import { useState, useMemo, useEffect } from 'react';
import type { FC } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Download,
  Banknote,
  CreditCard,
  Users,
  TrendingUp,
  ExternalLink,
  CheckCircle2,
  RotateCw,
  Search,
  Receipt,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  AlertCircle,
  Plus,
  Clock,
} from 'lucide-react';
import { PATHS } from '../../routes/paths';
import { Sidebar } from '../dashboard/Sidebar';
import { Header } from '../dashboard/Header';
import { OverdueDebtsReportView } from './OverdueDebtsReportView';
import { OutstandingDebtsReportView } from './OutstandingDebtsReportView';
import { getDashboardSummary } from '../../services/dashboardService';
import type { DashboardCurrencySummaryDto } from '../../types/dashboard';
import {
  getCollectionsReport,
  exportCollectionsReportCsv,
  printCollectionsReportHtml,
  formatPaymentMethod,
  toReportErrorMessage,
} from '../../services/reportService';
import type { CollectionsReportResponse, CollectionItem } from '../../types/report';
import {
  formatCurrency,
  groupTotalsByCurrency,
  normalizeCurrencyCode,
  CURRENCY_BADGE_STYLES,
  SUPPORTED_CURRENCIES,
  ALL_CURRENCY_CODES,
  type CurrencyCode,
} from '../../utils/currency';

type TimeRange = 'all' | 'daily' | 'weekly' | 'monthly';

export const ReportsScreen: FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Tab: 'collections' | 'overdue' | 'outstanding' derived from pathname
  const activeReportTab: 'collections' | 'overdue' | 'outstanding' = useMemo(() => {
    if (location.pathname === PATHS.OVERDUE_DEBTS_REPORT) return 'overdue';
    if (location.pathname === PATHS.OUTSTANDING_DEBTS_REPORT) return 'outstanding';
    return 'collections';
  }, [location.pathname]);

  const handleTabChange = (tab: 'collections' | 'overdue' | 'outstanding') => {
    if (tab === 'overdue') {
      navigate(PATHS.OVERDUE_DEBTS_REPORT);
    } else if (tab === 'outstanding') {
      navigate(PATHS.OUTSTANDING_DEBTS_REPORT);
    } else {
      navigate(PATHS.COLLECTIONS_REPORT);
    }
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState<'all' | CurrencyCode>('all');
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'نقداً' | 'تحويل بنكي' | 'بطاقة / محفظة'>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const [isLoading, setIsLoading] = useState(false);
  const [reportData, setReportData] = useState<CollectionsReportResponse | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Pagination
  const [pageNumber, setPageNumber] = useState(1);
  const pageSize = 20;

  // Overall dashboard stats from backend (0 if none)
  const [stats, setStats] = useState({
    collections: 0,
    debts: 0,
    activeCustomers: 0,
  });
  const [summaryByCurrency, setSummaryByCurrency] = useState<DashboardCurrencySummaryDto[]>([]);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // Fetch Dashboard summary from real backend
  useEffect(() => {
    getDashboardSummary()
      .then((data) => {
        if (data) {
          setStats({
            collections: typeof data.collectedAmount === 'number' ? data.collectedAmount : 0,
            debts: typeof data.remainingAmount === 'number' ? data.remainingAmount : 0,
            activeCustomers: typeof data.customersCount === 'number' ? data.customersCount : 0,
          });
          if (Array.isArray(data.summaryByCurrency)) {
            setSummaryByCurrency(data.summaryByCurrency);
          }
        }
      })
      .catch(() => {
        setStats({ collections: 0, debts: 0, activeCustomers: 0 });
      });
  }, []);

  const [refreshCounter, setRefreshCounter] = useState(0);

  const triggerRefresh = () => {
    setIsLoading(true);
    setRefreshCounter((c) => c + 1);
  };

  // Fetch collections report from https://whateq.runasp.net/api/reports/collections
  // Fetch up to 500 records so currency summaries, chart, and filters cover all records accurately
  useEffect(() => {
    let isMounted = true;
    let startStr = fromDate;
    let endStr = toDate;

    if (!fromDate && !toDate && timeRange !== 'all') {
      const today = new Date();
      endStr = today.toISOString().split('T')[0];
      if (timeRange === 'daily') {
        startStr = endStr;
      } else if (timeRange === 'weekly') {
        const pastWeek = new Date();
        pastWeek.setDate(today.getDate() - 7);
        startStr = pastWeek.toISOString().split('T')[0];
      } else if (timeRange === 'monthly') {
        const pastMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        startStr = pastMonth.toISOString().split('T')[0];
      }
    }

    const params = {
      fromDate: startStr ? `${startStr}T00:00:00Z` : undefined,
      toDate: endStr ? `${endStr}T23:59:59Z` : undefined,
      pageNumber: 1,
      pageSize: 500,
    };

    getCollectionsReport(params)
      .then((result) => {
        if (!isMounted) return;
        setReportData(result);
        setServerError(null);

        if (result && result.totalCollected > 0) {
          setStats((prev) => ({
            ...prev,
            collections: result.totalCollected,
          }));
        }
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        console.warn('Failed to load collections from server:', err);
        setServerError(toReportErrorMessage(err));
        setReportData({
          totalCollected: 0,
          totalRecords: 0,
          pageNumber: 1,
          pageSize: 500,
          items: [],
        });
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [timeRange, fromDate, toDate, refreshCounter]);

  // Client-side filtering by query & method
  const filteredCollections = useMemo(() => {
    if (!reportData || !reportData.items) return [];
    let list = reportData.items;

    if (methodFilter !== 'all') {
      list = list.filter((item) => formatPaymentMethod(item.paymentMethod) === methodFilter);
    }

    if (selectedCurrency !== 'all') {
      list = list.filter((item) => normalizeCurrencyCode(item.currency) === selectedCurrency);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (item) =>
          item.customerName.toLowerCase().includes(q) ||
          String(item.receiptNumber || '').toLowerCase().includes(q) ||
          String(item.id).toLowerCase().includes(q)
      );
    }

    return list;
  }, [reportData, searchQuery, methodFilter, selectedCurrency]);

  const totalPages = Math.max(1, Math.ceil(filteredCollections.length / pageSize));
  const safePageNumber = Math.min(pageNumber, totalPages);
  const paginatedCollections = useMemo(() => {
    const startIdx = (safePageNumber - 1) * pageSize;
    return filteredCollections.slice(startIdx, startIdx + pageSize);
  }, [filteredCollections, safePageNumber, pageSize]);

  // Group collections by currency - never sum different currencies together
  const collectionsByCurrency = useMemo(() => {
    return groupTotalsByCurrency(
      filteredCollections.map((item) => ({
        amount: item.amount,
        currency: item.currency,
      }))
    );
  }, [filteredCollections]);

  const isUnfilteredAllTime =
    timeRange === 'all' &&
    !fromDate &&
    !toDate &&
    !searchQuery.trim() &&
    methodFilter === 'all';

  // Authoritative per-currency collections: use Dashboard summary when unfiltered all-time
  // so it matches the Dashboard 100%, or sum all matching filtered records otherwise.
  const effectiveCollectionsByCurrency = useMemo(() => {
    if (isUnfilteredAllTime && summaryByCurrency.length > 0) {
      const map: Record<CurrencyCode, number> = { ILS: 0, USD: 0, EUR: 0, GBP: 0, JOD: 0 };
      summaryByCurrency.forEach((entry) => {
        const code = normalizeCurrencyCode(entry.currencyCode || entry.currencyId);
        map[code] = (map[code] || 0) + (Number(entry.collectedAmount) || 0);
      });
      return map;
    }
    const map: Record<CurrencyCode, number> = { ILS: 0, USD: 0, EUR: 0, GBP: 0, JOD: 0 };
    ALL_CURRENCY_CODES.forEach((c) => {
      map[c] = collectionsByCurrency[c].total;
    });
    return map;
  }, [isUnfilteredAllTime, summaryByCurrency, collectionsByCurrency]);

  // Authoritative per-currency outstanding debts (never sum mixed currencies into one number)
  const outstandingDebtsByCurrency = useMemo(() => {
    const map: Record<CurrencyCode, number> = { ILS: 0, USD: 0, EUR: 0, GBP: 0, JOD: 0 };
    summaryByCurrency.forEach((entry) => {
      const code = normalizeCurrencyCode(entry.currencyCode || entry.currencyId);
      map[code] = (map[code] || 0) + (Number(entry.remainingAmount) || 0);
    });
    return map;
  }, [summaryByCurrency]);

  // Dynamic Chart generation from REAL collections data (no hardcoded fake bars)
  const chartPoints = useMemo(() => {
    if (reportData?.chart && reportData.chart.length > 0) {
      return reportData.chart.map((pt) => ({
        label: pt.label,
        collections: pt.amount,
        debts: 0,
      }));
    }

    if (!reportData || reportData.items.length === 0) {
      return [];
    }

    // Group real collection amounts by period
    const groups: Record<string, number> = {};
    reportData.items.forEach((item) => {
      const dateKey = item.date ? item.date.split('T')[0] : 'أخرى';
      groups[dateKey] = (groups[dateKey] || 0) + item.amount;
    });

    const entries = Object.entries(groups);
    if (entries.length === 0) return [];

    return entries.map(([label, collections]) => ({
      label,
      collections,
      debts: 0,
    }));
  }, [reportData]);

  const maxChartVal = useMemo(() => {
    if (chartPoints.length === 0) return 1000;
    const max = Math.max(...chartPoints.map((p) => p.collections));
    return max > 0 ? max * 1.2 : 1000;
  }, [chartPoints]);

  const handleExportCsv = () => {
    if (!reportData || reportData.items.length === 0) {
      showToast('لا توجد بيانات تحصيلات مسجلة للتصدير');
      return;
    }
    exportCollectionsReportCsv(
      filteredCollections.length > 0 ? filteredCollections : reportData.items,
      `تقرير_التحصيلات_${new Date().toISOString().split('T')[0]}.csv`
    );
    showToast('تم تصدير تقرير التحصيلات بنجاح كملف CSV');
  };

  const handlePrintPdf = () => {
    if (!reportData || reportData.items.length === 0) {
      showToast('لا توجد بيانات تحصيلات مسجلة للطباعة');
      return;
    }
    const label = fromDate && toDate ? `من ${fromDate} إلى ${toDate}` : 'كافة السجلات المسجلة';
    printCollectionsReportHtml(
      {
        ...reportData,
        items: filteredCollections.length > 0 ? filteredCollections : reportData.items,
      },
      label
    );
    showToast('جاري فتح نافذة طباعة وتصدير التقرير...');
  };

  const handleViewReceipt = (item: CollectionItem) => {
    const paymentId = item.paymentId || item.id;
    navigate(`/payments/${paymentId}/receipt`, {
      state: {
        payment: {
          id: paymentId,
          receiptNumber: item.receiptNumber || `REC-${paymentId}`,
          amount: item.amount,
          date: item.date,
          customerName: item.customerName,
          method: formatPaymentMethod(item.paymentMethod),
          status: item.status || 'تم التحقق',
        },
      },
    });
  };

  return (
    <div
      className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0F19] text-[#09152B] dark:text-[#F8FAFC] font-cairo antialiased flex"
      dir="rtl"
    >
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-[#09152B] text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-200 border border-white/10">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-sm font-medium">{toastMessage}</span>
        </div>
      )}

      {/* Sidebar Navigation */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        activeTab="reports"
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:mr-72 transition-all duration-300">
        {/* Top Header */}
        <Header
          onMenuClick={() => setIsSidebarOpen(true)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="البحث في التحصيلات والسندات..."
        />

        {/* Reports Body Content */}
        <main className="p-4 sm:p-6 lg:p-8 space-y-6 flex-1">
          {/* Sub-navigation Tabs: تقرير التحصيلات / تقرير الديون المتأخرة */}
          <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200/80 dark:border-slate-800 pb-4">
            <button
              type="button"
              onClick={() => handleTabChange('collections')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeReportTab === 'collections'
                  ? 'bg-[#09152B] dark:bg-emerald-600 text-white shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Banknote className="w-4 h-4 text-emerald-400" />
              <span>تقرير التحصيلات (Collections)</span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('outstanding')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeReportTab === 'outstanding'
                  ? 'bg-[#09152B] dark:bg-emerald-600 text-white shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Receipt className="w-4 h-4 text-amber-500" />
              <span>تقرير الديون المستحقة (Outstanding Debts)</span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('overdue')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeReportTab === 'overdue'
                  ? 'bg-[#09152B] dark:bg-emerald-600 text-white shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Clock className="w-4 h-4 text-rose-500" />
              <span>تقرير الديون المتأخرة (Overdue Debts)</span>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                جديد
              </span>
            </button>
          </div>

          {activeReportTab === 'outstanding' ? (
            <OutstandingDebtsReportView />
          ) : activeReportTab === 'overdue' ? (
            <OverdueDebtsReportView />
          ) : (
            <>
              {/* Top Title & Actions Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-right">
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-bold font-cairo text-[#09152B] dark:text-[#F8FAFC] tracking-tight">
                  تقرير التحصيلات والبيانات المالية
                </h1>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  API مباشر
                </span>
              </div>
              <p className="mt-1 text-sm font-medium text-slate-500 dark:text-slate-400 font-cairo">
                بيانات حية مباشرة من الخادم لمتابعة سندات القبض، المبالغ المحصلة، والمديونيات
              </p>
            </div>

            {/* Actions: Refresh, CSV, PDF */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={triggerRefresh}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold border border-slate-200/80 dark:border-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                title="تحديث البيانات من الخادم"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold border border-slate-200/80 dark:border-slate-800 transition-colors cursor-pointer"
                title="تصدير كملف CSV"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>تصدير CSV</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#09152B] hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-xs cursor-pointer active:scale-98"
              >
                <Download className="w-4 h-4 text-white" />
                <span>تصدير / طباعة PDF</span>
              </button>
            </div>
          </div>

          {/* Metric / Stat Cards (3 Top Cards - Pure Live Data) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Card 1: إجمالي التحصيلات */}
            <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 sm:p-6 flex flex-col justify-between hover:border-emerald-500/30 dark:hover:border-emerald-500/30 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-200/60 dark:border-emerald-800/50 shrink-0">
                    <Banknote className="w-5 h-5" />
                  </div>
                  <span className="text-slate-600 dark:text-slate-300 text-sm font-bold">إجمالي التحصيلات</span>
                </div>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40">
                  {isUnfilteredAllTime ? 'كافة الفترات' : 'حسب الفلتر'}
                </span>
              </div>

              <div className="mt-4 text-right">
                {selectedCurrency !== 'all' ? (
                  <div className="flex items-baseline gap-2 py-2" dir="ltr">
                    <span className="text-3xl font-black font-jakarta tabular-nums text-emerald-600 dark:text-emerald-400 tracking-tight">
                      {effectiveCollectionsByCurrency[selectedCurrency].toLocaleString('en-US', {
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <span className="text-sm font-bold text-slate-500 dark:text-slate-400 font-cairo">
                      {SUPPORTED_CURRENCIES[selectedCurrency].symbol} ({SUPPORTED_CURRENCIES[selectedCurrency].labelAr})
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {(() => {
                      const activeCodes = ALL_CURRENCY_CODES.filter(
                        (c) => effectiveCollectionsByCurrency[c] > 0
                      );
                      const displayCodes: CurrencyCode[] =
                        activeCodes.length > 0 ? activeCodes : ['ILS'];

                      return displayCodes.map((curr) => (
                        <div
                          key={curr}
                          className="flex items-baseline justify-between py-2 first:pt-0 last:pb-0"
                        >
                          <span className="text-xs sm:text-[13px] font-semibold text-slate-600 dark:text-slate-400">
                            {SUPPORTED_CURRENCIES[curr].labelAr}
                          </span>
                          <div className="inline-flex items-baseline gap-1 font-jakarta tabular-nums" dir="ltr">
                            <span className="text-lg sm:text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                              {effectiveCollectionsByCurrency[curr].toLocaleString('en-US', {
                                maximumFractionDigits: 2,
                              })}
                            </span>
                            <span className="text-xs font-bold text-emerald-600/80 dark:text-emerald-400/80">
                              {SUPPORTED_CURRENCIES[curr].symbol}
                            </span>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                )}

                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/70 flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                  <span>مبالغ مسددة مؤكدة مفصولة بالعملة</span>
                </div>
              </div>
            </div>

            {/* Card 2: الديون القائمة */}
            <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 sm:p-6 flex flex-col justify-between hover:border-blue-500/30 dark:hover:border-blue-500/30 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-200/60 dark:border-blue-800/50 shrink-0">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <span className="text-slate-600 dark:text-slate-300 text-sm font-bold">الديون القائمة</span>
                </div>
              </div>

              <div className="mt-4 text-right">
                {selectedCurrency !== 'all' ? (
                  <div className="flex items-baseline gap-2 py-2" dir="ltr">
                    <span className="text-3xl font-black font-jakarta tabular-nums text-[#09152B] dark:text-[#F8FAFC] tracking-tight">
                      {(summaryByCurrency.length > 0
                        ? outstandingDebtsByCurrency[selectedCurrency]
                        : stats.debts
                      ).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </span>
                    <span className="text-sm font-bold text-slate-500 dark:text-slate-400 font-cairo">
                      {SUPPORTED_CURRENCIES[selectedCurrency].symbol} ({SUPPORTED_CURRENCIES[selectedCurrency].labelAr})
                    </span>
                  </div>
                ) : summaryByCurrency.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {(() => {
                      const activeCodes = ALL_CURRENCY_CODES.filter(
                        (c) => outstandingDebtsByCurrency[c] > 0
                      );
                      const displayCodes: CurrencyCode[] =
                        activeCodes.length > 0 ? activeCodes : ['ILS'];

                      return displayCodes.map((curr) => (
                        <div
                          key={curr}
                          className="flex items-baseline justify-between py-2 first:pt-0 last:pb-0"
                        >
                          <span className="text-xs sm:text-[13px] font-semibold text-slate-600 dark:text-slate-400">
                            {SUPPORTED_CURRENCIES[curr].labelAr}
                          </span>
                          <div className="inline-flex items-baseline gap-1 font-jakarta tabular-nums" dir="ltr">
                            <span className="text-lg sm:text-xl font-extrabold text-[#09152B] dark:text-[#F8FAFC]">
                              {outstandingDebtsByCurrency[curr].toLocaleString('en-US', {
                                maximumFractionDigits: 2,
                              })}
                            </span>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                              {SUPPORTED_CURRENCIES[curr].symbol}
                            </span>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                ) : (
                  <div className="flex items-baseline gap-1.5 justify-start py-2">
                    <span className="text-3xl font-black font-jakarta tabular-nums text-[#09152B] dark:text-[#F8FAFC] tracking-tight">
                      {stats.debts.toLocaleString('en-US')}
                    </span>
                    <span className="text-sm font-semibold text-slate-500 dark:text-slate-400 font-cairo">شيكل</span>
                  </div>
                )}

                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/70 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                  <CreditCard className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>
                    {stats.debts > 0 ? 'مستحقات قائمة مفصولة بالعملة' : 'لا توجد ديون مسجلة بعد'}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 3: العملاء النشطون */}
            <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-6 flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 flex items-center justify-center border border-slate-200/60 dark:border-slate-700/60">
                  <Users className="w-6 h-6" />
                </div>
                <span className="text-slate-500 dark:text-slate-400 text-sm font-medium">العملاء النشطون</span>
              </div>

              <div className="mt-5 text-right">
                <div className="flex items-baseline gap-1.5 justify-start">
                  <span className="text-3xl font-black font-jakarta tabular-nums text-[#09152B] dark:text-[#F8FAFC] tracking-tight">
                    {stats.activeCustomers.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {stats.activeCustomers > 0
                      ? `${stats.activeCustomers.toLocaleString('en-US')} عميل مسجل`
                      : 'لا يوجد عملاء مسجلون بعد'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Filters Bar: Time Range & Custom Date */}
          <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Range Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 bg-slate-100 dark:bg-[#0B0F19] rounded-xl border border-slate-200/60 dark:border-slate-800">
                {(
                  [
                    { id: 'all', label: 'كافة الفترات' },
                    { id: 'daily', label: 'اليوم' },
                    { id: 'weekly', label: 'آخر 7 أيام' },
                    { id: 'monthly', label: 'هذا الشهر' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setTimeRange(chip.id);
                      setFromDate('');
                      setToDate('');
                    }}
                    className={`px-3 py-1 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      timeRange === chip.id && !fromDate && !toDate
                        ? 'bg-[#09152B] text-white dark:bg-emerald-600 dark:text-white font-bold shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {/* Currency Selector Pills */}
              <div className="inline-flex p-1 bg-slate-100 dark:bg-[#0B0F19] rounded-xl border border-slate-200/60 dark:border-slate-800">
                {(
                  [
                    { id: 'all', label: 'كافة العملات' },
                    { id: 'ILS', label: '₪ شيكل' },
                    { id: 'USD', label: '$ دولار' },
                    { id: 'JOD', label: 'د.أ دينار' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setSelectedCurrency(chip.id)}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      selectedCurrency === chip.id
                        ? 'bg-[#09152B] text-white dark:bg-emerald-600 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Dates & Method */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-medium">من:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 font-jakarta tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-medium">إلى:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 font-jakarta tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-medium">طريقة الدفع:</span>
                <select
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value as 'all' | 'نقداً' | 'تحويل بنكي' | 'بطاقة / محفظة')}
                  className="bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="all">الكل</option>
                  <option value="نقداً">نقداً</option>
                  <option value="تحويل بنكي">تحويل بنكي</option>
                  <option value="بطاقة / محفظة">بطاقة / محفظة</option>
                </select>
              </div>
            </div>
          </div>

          {/* Chart Section: توجهات التحصيل (Dynamic or Clean Zero State) */}
          <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <h2 className="text-lg font-bold font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                توجهات التحصيل المالي المباشر
              </h2>

              <div className="flex items-center gap-6 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-[#007a3d]" />
                  <span>التحصيلات الفعلية</span>
                </div>
              </div>
            </div>

            {chartPoints.length === 0 ? (
              <div className="h-56 sm:h-64 flex flex-col items-center justify-center text-center p-6 bg-slate-50/6 dark:bg-slate-800/60 dark:bg-slate-800/60 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                <TrendingUp className="w-10 h-10 text-slate-300 mb-2" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300 font-cairo">
                  لا توجد حركات مالية مسجلة على الخادم في هذا النطاق لعرض الرسم البياني
                </p>
                <p className="text-xs text-slate-400 mt-1 font-cairo">
                  عند تسجيل عمليات تحصيل أو سداد جديدة، ستظهر الأعمدة والمؤشرات البيانية هنا تلقائياً.
                </p>
              </div>
            ) : (
              <div className="relative pt-4 pb-2">
                <div className="flex">
                  {/* Bars Area */}
                  <div className="flex-1 relative h-56 sm:h-64 border-r border-slate-200/80">
                    <div className="absolute inset-0 pb-8 flex items-end justify-around px-2 sm:px-6">
                      {chartPoints.map((item, idx) => {
                        const heightPercent = Math.min(100, (item.collections / maxChartVal) * 100);
                        return (
                          <div
                            key={`chart-bar-${item.label}-${idx}`}
                            className="flex flex-col items-center justify-end h-full flex-1 max-w-[80px]"
                          >
                            <div
                              style={{ height: `${heightPercent}%` }}
                              className="w-5 sm:w-8 bg-[#007a3d] hover:bg-[#009148] rounded-t-sm transition-all duration-300 relative cursor-pointer shadow-xs group"
                            >
                              <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-9 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[11px] font-cairo py-1 px-2.5 rounded-md whitespace-nowrap shadow-lg z-20 pointer-events-none">
                                {item.collections.toLocaleString('en-US')} شيكل
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* X-Axis Labels */}
                    <div className="absolute bottom-0 inset-x-0 h-8 flex items-center justify-around px-2 sm:px-6">
                      {chartPoints.map((item, idx) => (
                        <span
                          key={`x-${item.label}-${idx}`}
                          className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex-1 text-center truncate"
                        >
                          {item.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Server Error Alert Banner */}
          {serverError && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 font-cairo shadow-xs">
              <div className="flex items-center gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <p className="font-bold text-sm">تنبيه من خادم البيانات</p>
                  <p className="text-xs text-amber-700 mt-0.5">{serverError}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                {serverError.includes('تسجيل الدخول') || serverError.includes('401') ? (
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="px-3 py-1.5 bg-[#051838] hover:bg-[#072454] text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                  >
                    تسجيل الدخول الآن
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={triggerRefresh}
                    className="px-3 py-1.5 bg-amber-200 hover:bg-amber-300 text-amber-900 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>إعادة المحاولة</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Collections Report Table: جدول التحصيلات الحقيقي من الخادم */}
          <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold font-cairo text-[#09152B] dark:text-[#F8FAFC]">
                  سجل عمليات التحصيل المباشرة (Collections Report)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  سندات القبض المسجلة المستلمة من رابط الـ API: https://whateq.runasp.net/api/reports/collections
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="البحث بالعميل أو رقم السند..."
                    className="bg-slate-50 dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-xl pr-9 pl-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-bold text-xs bg-slate-50 dark:bg-[#0B0F19]/40">
                    <th className="px-6 py-4">رقم السند</th>
                    <th className="px-6 py-4">اسم العميل</th>
                    <th className="px-6 py-4">المبلغ المحصل</th>
                    <th className="px-6 py-4 text-center">العملة</th>
                    <th className="px-6 py-4">تاريخ السداد</th>
                    <th className="px-6 py-4">طريقة الدفع</th>
                    <th className="px-6 py-4">الحالة</th>
                    <th className="px-6 py-4 text-center">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {isLoading ? (
                    <tr>
                      <td colSpan={8} className="py-14 text-center text-slate-400">
                        <div className="flex flex-col items-center gap-2">
                          <RotateCw className="w-6 h-6 animate-spin text-emerald-600" />
                          <span className="text-xs font-cairo">جاري تحميل البيانات من الخادم...</span>
                        </div>
                      </td>
                    </tr>
                  ) : serverError ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-500 dark:text-slate-400">
                        <div className="flex flex-col items-center gap-2.5 max-w-md mx-auto p-4">
                          <AlertCircle className="w-8 h-8 text-amber-500" />
                          <p className="font-bold text-slate-800 dark:text-slate-200 text-sm font-cairo">
                            تعذر تحميل البيانات من السيرفر
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-cairo text-center leading-relaxed">
                            {serverError}
                          </p>
                          {serverError.includes('تسجيل الدخول') || serverError.includes('401') ? (
                            <button
                              type="button"
                              onClick={() => navigate('/login')}
                              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-[#09152B] text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              الانتقال لتسجيل الدخول
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={triggerRefresh}
                              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                              <span>إعادة المحاولة</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : filteredCollections.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-14 text-center text-slate-400">
                        <div className="flex flex-col items-center gap-2.5 max-w-sm mx-auto">
                          <Receipt className="w-8 h-8 text-slate-300" />
                          <p className="font-bold text-slate-700 dark:text-slate-300 text-sm font-cairo">
                            لا توجد سجلات تحصيل مسجلة على الخادم
                          </p>
                          <p className="text-xs text-slate-400 font-cairo text-center leading-relaxed">
                            لم يتم تسجيل أي عمليات تحصيل أو سندات قبض في قاعدة البيانات حتى الآن. عند تسجيل أول دفعة من قسم العملاء أو الفواتير، ستظهر بياناتها هنا مباشرة.
                          </p>
                          <button
                            type="button"
                            onClick={() => navigate('/customers')}
                            className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>عرض العملاء وتسجيل دفعة جديدة</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedCollections.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors group"
                      >
                        {/* Receipt Number */}
                        <td className="px-6 py-4 font-jakarta tabular-nums font-bold text-xs text-[#09152B] dark:text-[#F8FAFC]">
                          {item.receiptNumber || item.id}
                        </td>

                        {/* Customer Name */}
                        <td className="px-6 py-4 font-semibold text-slate-800 dark:text-slate-200">
                          {item.customerName}
                        </td>

                        {/* Collected Amount */}
                        <td className="px-6 py-4 font-black font-jakarta tabular-nums text-emerald-600 dark:text-emerald-400">
                          <span dir="ltr" className="inline-block">
                            {formatCurrency(item.amount, item.currency)}
                          </span>
                        </td>

                        {/* Currency Badge */}
                        <td className="px-6 py-4 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold font-jakarta tabular-nums ${
                              CURRENCY_BADGE_STYLES[normalizeCurrencyCode(item.currency)]
                            }`}
                          >
                            {normalizeCurrencyCode(item.currency)}
                          </span>
                        </td>

                        {/* Payment Date */}
                        <td className="px-6 py-4 text-slate-500 dark:text-slate-400 font-jakarta tabular-nums font-medium">
                          {item.date}
                        </td>

                        {/* Payment Method */}
                        <td className="px-6 py-4">
                          <span className="inline-block px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {formatPaymentMethod(item.paymentMethod)}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="px-6 py-4">
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-100 dark:border-emerald-800/40">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>{item.status || 'مكتمل'}</span>
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="px-6 py-4 text-center">
                          <button
                            type="button"
                            onClick={() => handleViewReceipt(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-[#09152B] hover:text-white dark:hover:bg-emerald-600 dark:hover:text-white rounded-lg transition-colors cursor-pointer"
                            title="عرض سند القبض الإلكتروني"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>عرض السند</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer with Pagination */}
            <div className="p-4 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-[#0B0F19]/30">
              <div className="font-jakarta tabular-nums">
                عرض {paginatedCollections.length} من إجمالي {filteredCollections.length} سجل
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPageNumber(Math.max(1, safePageNumber - 1))}
                  disabled={safePageNumber <= 1 || isLoading}
                  className="p-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  title="الصفحة السابقة"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <span className="px-2 font-semibold text-slate-700 dark:text-slate-300 font-jakarta tabular-nums">
                  صفحة {safePageNumber} من {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() => setPageNumber(Math.min(totalPages, safePageNumber + 1))}
                  disabled={safePageNumber >= totalPages || isLoading}
                  className="p-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  title="الصفحة التالية"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </main>
      </div>
    </div>
  );
};

export default ReportsScreen;
