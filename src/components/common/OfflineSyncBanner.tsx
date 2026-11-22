import { useState, useEffect } from 'react';
import type { FC } from 'react';
import {
  WifiOff,
  Wifi,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  X,
  Clock,
  Layers,
} from 'lucide-react';
import {
  isOnline,
  getOfflineQueue,
  getPendingCount,
  syncAllPending,
  isSyncing,
  initOfflineSyncListeners,
  type OfflineQueueItem,
} from '../../services/offlineSyncService';

export const OfflineSyncBanner: FC = () => {
  const [online, setOnline] = useState<boolean>(isOnline);
  const [pendingCount, setPendingCount] = useState<number>(getPendingCount);
  const [queue, setQueue] = useState<OfflineQueueItem[]>(getOfflineQueue);
  const [syncing, setSyncing] = useState<boolean>(isSyncing);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  useEffect(() => {
    // Start global listeners
    const cleanup = initOfflineSyncListeners();

    const updateState = () => {
      setOnline(isOnline());
      setPendingCount(getPendingCount());
      setQueue(getOfflineQueue());
      setSyncing(isSyncing());
    };

    const handleQueueChange = () => {
      updateState();
    };

    const handleSyncStart = () => {
      setSyncing(true);
    };

    const handleSyncComplete = (e: Event) => {
      setSyncing(false);
      updateState();
      const customEvent = e as CustomEvent<{ total: number; succeeded: number; failed: number }>;
      if (customEvent.detail && customEvent.detail.succeeded > 0) {
        setSuccessToast(`تمت مزامنة ${customEvent.detail.succeeded} عملية بنجاح ✓`);
        setTimeout(() => setSuccessToast(null), 4000);
      }
    };

    const handleOnline = () => {
      setOnline(true);
      updateState();
    };

    const handleOffline = () => {
      setOnline(false);
      updateState();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('watheq:offline-queue-changed', handleQueueChange);
    window.addEventListener('watheq:offline-sync-start', handleSyncStart);
    window.addEventListener('watheq:offline-sync-complete', handleSyncComplete);

    return () => {
      cleanup();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('watheq:offline-queue-changed', handleQueueChange);
      window.removeEventListener('watheq:offline-sync-start', handleSyncStart);
      window.removeEventListener('watheq:offline-sync-complete', handleSyncComplete);
    };
  }, []);

  const handleManualSync = async () => {
    if (syncing || !online) return;
    setSyncing(true);
    try {
      await syncAllPending();
    } finally {
      setSyncing(false);
      setPendingCount(getPendingCount());
      setQueue(getOfflineQueue());
    }
  };

  // If online and no pending items and no toast, show nothing to keep UI clean
  if (online && pendingCount === 0 && !successToast) {
    return null;
  }

  return (
    <>
      {/* Floating Success Toast when sync finishes */}
      {successToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] bg-emerald-600 text-white px-5 py-2.5 rounded-full shadow-xl flex items-center gap-2.5 text-xs sm:text-sm font-bold animate-bounce select-none">
          <CheckCircle2 className="w-4 h-4 text-emerald-200" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Main Banner / Pill */}
      <div
        dir="rtl"
        className={`fixed bottom-4 left-4 z-[9998] transition-all duration-300 max-w-sm sm:max-w-md ${
          !online
            ? 'bg-[#09152B] dark:bg-[#070D18] text-white border border-amber-500/40 shadow-2xl'
            : 'bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 border border-emerald-500/30 shadow-xl'
        } rounded-2xl p-3 sm:p-3.5 flex items-center justify-between gap-3`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              !online
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
            }`}
          >
            {!online ? (
              <WifiOff className="w-4 h-4 animate-pulse" />
            ) : syncing ? (
              <RefreshCw className="w-4 h-4 animate-spin text-emerald-500" />
            ) : (
              <Wifi className="w-4 h-4 text-emerald-500" />
            )}
          </div>

          <div className="flex flex-col min-w-0 text-right">
            <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm">
              <span>{!online ? 'وضع عدم الاتصال (أوفلاين)' : 'الإنترنت متصل'}</span>
              {pendingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-500 dark:text-amber-400 font-extrabold border border-amber-500/30">
                  {pendingCount} معلقة
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-400 truncate">
              {!online
                ? 'يتم حفظ عملياتك محلياً وتزامن فور عودة النت'
                : pendingCount > 0
                ? 'توجد عمليات معلقة بانتظار المزامنة بالسحابة'
                : 'كافة البيانات متزامنة بالكامل'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {online && pendingCount > 0 && (
            <button
              type="button"
              onClick={handleManualSync}
              disabled={syncing}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'جاري المزامنة...' : 'مزامنة الآن'}</span>
            </button>
          )}

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-700/30 transition cursor-pointer"
              title="عرض تفاصيل العمليات المعلقة"
              aria-label="عرض تفاصيل العمليات المعلقة"
            >
              <Layers className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Offline Queue Details Modal */}
      {isModalOpen && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[10000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 rounded-3xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base sm:text-lg">سجل العمليات المعلقة (أوفلاين)</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    البيانات المسجلة بدون إنترنت والمحفوظة بأمان محلياً
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal List Body */}
            <div className="p-6 overflow-y-auto space-y-3 flex-1 divide-y divide-slate-100 dark:divide-slate-800">
              {queue.length === 0 ? (
                <div className="py-12 text-center text-slate-400 space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                  <p className="font-bold text-sm">لا توجد أي عمليات معلقة حالياً</p>
                  <p className="text-xs">كافة القيود وسندات القبض متزامنة مع السيرفر بالكامل.</p>
                </div>
              ) : (
                queue.map((item) => (
                  <div key={item.id} className="pt-3 first:pt-0 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          item.status === 'SUCCESS'
                            ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : item.status === 'SYNCING'
                            ? 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                            : item.status === 'FAILED'
                            ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                            : 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                        }`}
                      >
                        {item.status === 'SUCCESS' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : item.status === 'SYNCING' ? (
                          <RefreshCw className="w-4 h-4 animate-spin" />
                        ) : item.status === 'FAILED' ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : (
                          <Clock className="w-4 h-4" />
                        )}
                      </div>

                      <div className="min-w-0 text-right">
                        <p className="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-100 truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                          <span>{new Date(item.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
                          <span>•</span>
                          <span
                            className={
                              item.status === 'SUCCESS'
                                ? 'text-emerald-500 font-semibold'
                                : item.status === 'SYNCING'
                                ? 'text-blue-500 font-semibold'
                                : item.status === 'FAILED'
                                ? 'text-rose-500 font-semibold'
                                : 'text-amber-500 font-semibold'
                            }
                          >
                            {item.status === 'SUCCESS'
                              ? 'تمت المزامنة'
                              : item.status === 'SYNCING'
                              ? 'جاري المزامنة...'
                              : item.status === 'FAILED'
                              ? `فشلت (${item.lastError || 'خطأ'})`
                              : 'معلقة بانتظار النت'}
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                الحالة: {online ? '🟢 متصل بالإنترنت' : '🔴 غير متصل بالإنترنت'}
              </span>

              {online && pendingCount > 0 && (
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={syncing}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'جاري المزامنة...' : 'مزامنة جميع العمليات الآن'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
