import { httpClient, ApiError } from '../api/httpClient';
import type { CreateDebtPayload, DebtDto, DeleteDebtResponseDto, UpdateDebtPayload } from '../types/debt';
import type { CustomerDto } from '../types/customer';
import { getCustomers, getStoredNationalId } from './customerService';
import { isOnline, enqueueOfflineItem } from './offlineSyncService';

/**
 * POST https://whateq.runasp.net/api/Debt/createDebt
 *
 * Confirmed directly from the backend's Swagger/OpenAPI listing (Debt
 * section): `POST /api/Debt/createDebt` creates a debt, and
 * `PUT /api/Debt/{id}` updates one. The previous guess, `/Debt/addDebt`,
 * did not exist on the server at all — every request to it came back as
 * an empty 405 Method Not Allowed with no Allow header, which is what a
 * hosting layer returns for a route it doesn't recognize, not what a
 * real controller returns for a wrong HTTP verb on a route it does know.
 */
const CREATE_DEBT_PATH = '/Debt/createDebt';

/**
 * Aligned directly with Backend (/api/Currency/getCurrencies) & utils/currency.ts:
 * - ILS (id: 4, ₪ شيكل إسرائيلي) - Default
 * - USD (id: 1, $ دولار أمريكي)
 * - EUR (id: 2, € يورو أوروبي)
 * - GBP (id: 3, £ جنيه إسترليني)
 * - JOD (id: 5, د.أ دينار أردني)
 */
export const DEFAULT_CURRENCY_ID = 4;

/** The Arabic fallback business string used when no notes were entered. */
const DEFAULT_DEBT_REASON = 'تسجيل دين جديد';

/**
 * The backend's Create Debt contract marks `reason` as required, but the
 * "Add New Debt" screen (per its reference screenshot) must never render a
 * Reason field. This function is the single, isolated place that resolves
 * that mismatch: it is never called from JSX, only from
 * buildCreateDebtPayload below.
 */
export function resolveDebtReason(notes: string | undefined): string {
  return notes?.trim() || DEFAULT_DEBT_REASON;
}

import { getCurrencyConfig, getCurrencyId, type CurrencyCode } from '../utils/currency';

export interface AddDebtFormValues {
  customerId: string;
  amount: string;
  dueDate: string; // yyyy-mm-dd or ISO string
  notes: string;
  reason?: string;
  currencyId?: number;
  currencyCode?: CurrencyCode | string;
  sendNotification?: boolean;
  sendTelegramNotification?: boolean;
  sendWhatsAppNotification?: boolean;
  notifyCustomer?: boolean;
}

/**
 * Converts an <input type="date"> value ("yyyy-mm-dd") into the ISO
 * datetime string format the API expects (e.g. "2026-10-01T00:00:00").
 */
function toIsoDueDate(dateOnly: string): string {
  return `${dateOnly}T00:00:00`;
}

/**
 * Assembles the exact request body sent to the Create Debt API from the
 * values the visible form actually collects, applying the reason/currency
 * fallbacks and telegram/notification activation flags.
 */
export function buildCreateDebtPayload(values: AddDebtFormValues): CreateDebtPayload {
  const currencyId = Number(
    values.currencyId ??
    (values.currencyCode ? getCurrencyId(values.currencyCode) : DEFAULT_CURRENCY_ID)
  );

  // Notification flags are intentionally set to false on debt creation.
  // The backend sends a "new debt" message when these are true, and a
  // separate call to sendDebtReminder() (POST /Debt/send-reminder) also
  // sends a Telegram reminder — resulting in two messages for the same
  // debt creation event. Reminders must only be sent explicitly via
  // dedicated UI actions (e.g. the bell icon in OverduePaymentsTable or
  // CustomersScreen), never automatically on creation.
  const shouldNotify = false;

  const cleanReason = values.reason?.trim();
  const cleanNotes = values.notes?.trim();

  let finalReason: string;
  let finalNotes: string | null;

  if (cleanReason && cleanNotes) {
    if (cleanReason === cleanNotes) {
      // Backend concatenates Reason + "\n" + Notes into Description.
      // If both are identical, omit notes so it's not repeated twice.
      finalReason = cleanReason;
      finalNotes = null;
    } else {
      finalReason = cleanReason;
      finalNotes = cleanNotes;
    }
  } else if (cleanReason) {
    finalReason = cleanReason;
    finalNotes = null;
  } else if (cleanNotes) {
    finalReason = cleanNotes;
    finalNotes = null;
  } else {
    finalReason = DEFAULT_DEBT_REASON;
    finalNotes = null;
  }

  return {
    customerId: Number(values.customerId),
    amount: Number(values.amount),
    currencyId,
    reason: finalReason,
    dueDate: values.dueDate.includes('T') ? values.dueDate : toIsoDueDate(values.dueDate),
    notes: finalNotes,
    sendNotification: shouldNotify,         // false — see comment above
    sendTelegramNotification: shouldNotify,  // false
    sendWhatsAppNotification: shouldNotify,  // false
    sendInvoiceNotification: shouldNotify,   // false
    notifyCustomer: shouldNotify,            // false
    sendTelegram: shouldNotify,              // false
    sendWhatsApp: shouldNotify,              // false
    sendViaTelegram: shouldNotify,           // false
    sendViaWhatsApp: shouldNotify,           // false
  };
}

export async function createDebt(values: AddDebtFormValues): Promise<DebtDto> {
  const payload = buildCreateDebtPayload(values);
  console.log('[createDebt] POST', CREATE_DEBT_PATH, payload);

  const optimisticDebt: DebtDto = {
    id: `offline-debt-${Date.now()}`,
    customerId: payload.customerId,
    amount: payload.amount,
    currencyId: payload.currencyId,
    currencyCode: values.currencyCode || 'ILS',
    dueDate: payload.dueDate,
    notes: payload.notes ?? undefined,
    reason: payload.reason,
    status: 'معلق (أوفلاين)',
    isOfflinePending: true,
  };

  // If already offline, enqueue immediately without failing
  if (!isOnline()) {
    enqueueOfflineItem({
      type: 'CREATE_DEBT',
      title: `تسجيل دين: ${payload.amount} ${values.currencyCode || '₪'}`,
      endpoint: CREATE_DEBT_PATH,
      method: 'POST',
      payload: payload as unknown as Record<string, unknown>,
      localOptimisticData: optimisticDebt as unknown as Record<string, unknown>,
    });
    return optimisticDebt;
  }

  try {
    return await httpClient.post<DebtDto>(CREATE_DEBT_PATH, payload);
  } catch (err: unknown) {
    if (err instanceof ApiError && (err.status === 0 || err.message === 'NETWORK_ERROR')) {
      enqueueOfflineItem({
        type: 'CREATE_DEBT',
        title: `تسجيل دين: ${payload.amount} ${values.currencyCode || '₪'}`,
        endpoint: CREATE_DEBT_PATH,
        method: 'POST',
        payload: payload as unknown as Record<string, unknown>,
        localOptimisticData: optimisticDebt as unknown as Record<string, unknown>,
      });
      return optimisticDebt;
    }
    throw err;
  }
}

/* ---------------------------------------------------------------------- */
/* Update Debt — PUT /api/Debt/{id}                                        */
/* ---------------------------------------------------------------------- */

const updateDebtPath = (id: string | number) => `/Debt/${id}`;

/** Same reason fallback used for create — the single "notes" field the
 * form actually collects doubles as `reason` when nothing more specific
 * was typed, mirroring resolveDebtReason above. */
function resolveUpdateReason(notes: string | undefined): string {
  return notes?.trim() || 'تحديث بيانات الدين';
}

export interface UpdateDebtFormValues extends AddDebtFormValues {
  /** Kept from the debt's current currency unless the caller overrides it. */
  currencyId?: number;
  currencyCode?: CurrencyCode | string;
}

export function buildUpdateDebtPayload(values: UpdateDebtFormValues): UpdateDebtPayload {
  const currencyId = Number(
    values.currencyId ??
    (values.currencyCode ? getCurrencyId(values.currencyCode) : DEFAULT_CURRENCY_ID)
  );

  return {
    customerId: Number(values.customerId),
    amount: Number(values.amount),
    currencyId,
    reason: resolveUpdateReason(values.notes),
    dueDate: toIsoDueDate(values.dueDate),
    notes: values.notes?.trim() ? values.notes.trim() : null,
  };
}

export async function updateDebt(
  debtId: string | number,
  values: UpdateDebtFormValues
): Promise<DebtDto> {
  const payload = buildUpdateDebtPayload(values);
  // eslint-disable-next-line no-console
  console.log('[updateDebt] PUT', updateDebtPath(debtId), payload);
  return httpClient.put<DebtDto>(updateDebtPath(debtId), payload);
}

/**
 * Per the documented rule: editing a debt whose current status is
 * "Confirmed" requires a non-empty `notes` explaining the change — the
 * backend rejects the request otherwise. The screen can't know the debt's
 * live status without fetching it, so this is checked client-side against
 * the status captured when the debt was created/last edited (see
 * rememberEditableDebt below) before the request is even sent.
 */
export function validateUpdateNotesForStatus(
  status: string | null | undefined,
  notes: string
): string | null {
  if (status === 'Confirmed' && !notes.trim()) {
    return 'هذا الدين مؤكد — يجب إضافة ملاحظة توضح سبب التعديل.';
  }
  return null;
}

/** Maps updateDebt errors to user-friendly Arabic messages, incl. known backend business errors. */
export function toUpdateDebtErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // eslint-disable-next-line no-console
    console.error('[updateDebt] backend responded with an error:', {
      status: error.status,
      body: error.body,
    });

    const body = error.body as Record<string, unknown> | string | null;
    let message = '';
    if (typeof body === 'object' && body !== null) {
      if (typeof body.message === 'string') message = body.message;
      else if (typeof body.detail === 'string') message = body.detail;
      else if (typeof body.title === 'string' && body.title !== 'One or more validation errors occurred.') message = body.title;
      else if (body.errors && typeof body.errors === 'object') {
        const errorEntries = Object.entries(body.errors as Record<string, string[] | string>);
        const parts: string[] = [];
        for (const [field, errs] of errorEntries) {
          const list = Array.isArray(errs) ? errs : [String(errs)];
          for (const item of list) {
            if (typeof item === 'string' && item.trim()) {
              if (item.toLowerCase().includes('past') || field.toLowerCase().includes('duedate') || item.includes('تاريخ')) {
                parts.push('تاريخ الاستحقاق يجب أن يكون اليوم أو في المستقبل.');
              } else if (item.toLowerCase().includes('greater than zero') || field.toLowerCase().includes('amount')) {
                parts.push('يجب أن يكون مبلغ الدين أكبر من صفر.');
              } else if (field.toLowerCase().includes('customer')) {
                parts.push('العميل المحدد غير صالح.');
              } else {
                parts.push(item);
              }
            }
          }
        }
        if (parts.length > 0) {
          return parts.join(' - ');
        }
      }
    } else if (typeof body === 'string') {
      message = body;
    }

    if (message.includes('No business found for the current merchant')) {
      return 'لا يوجد نشاط تجاري مرتبط بحسابك. يرجى التواصل مع الدعم.';
    }
    if (message.includes('Debt not found')) {
      return 'تعذر العثور على هذا الدين. قد يكون قد حُذف أو تم تعديله من مكان آخر.';
    }
    if (message.includes('Customer not found')) {
      return 'تعذر العثور على هذا العميل.';
    }
    if (message.includes('does not exist') && message.toLowerCase().includes('currency')) {
      return 'العملة المحددة غير موجودة.';
    }
    if (message.includes('A note explaining changes to a confirmed debt is required')) {
      return 'هذا الدين مؤكد — يجب إضافة ملاحظة توضح سبب التعديل.';
    }
    if (message.includes('Debt amount must be greater than zero') || message.toLowerCase().includes('amount')) {
      return 'يجب أن يكون مبلغ الدين أكبر من صفر.';
    }
    if (message.includes('A valid customer is required')) {
      return 'يجب اختيار عميل صحيح.';
    }
    if (message.toLowerCase().includes('past') || message.toLowerCase().includes('duedate') || message.includes('تاريخ')) {
      return 'تاريخ الاستحقاق يجب أن يكون اليوم أو تاريخاً مستقبلياً.';
    }

    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 400) {
      return message ? message : 'يرجى التحقق من صحة البيانات (مبلغ الدين وتاريخ الاستحقاق في المستقبل).';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية تنفيذ هذا الإجراء.';
    }
    if (error.status === 404) {
      return 'تعذر العثور على البيانات المطلوبة.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.';
    }
    return 'تعذر تحديث الدين. يرجى المحاولة مرة أخرى.';
  }
  return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
}

/* ---------------------------------------------------------------------- */
/* Delete Debt — DELETE /api/Debt/{id}?confirmDeleteWithPayments=...       */
/*                                                                          */
/* Per the documented contract, a debt with prior payments is NOT deleted  */
/* on the first call: the backend responds 400 with                        */
/* requiresConfirmation=true and the frontend must re-send the same        */
/* request with confirmDeleteWithPayments=true once the merchant confirms  */
/* they also want the associated payments deleted. Query parameter is used */
/* (not the request-body alternative) per the doc's own "Important         */
/* Frontend Note" recommending it for clarity. No UserId is ever sent —    */
/* the backend extracts it from the JWT.                                   */
/* ---------------------------------------------------------------------- */

const deleteDebtPath = (id: string | number, confirmDeleteWithPayments: boolean) =>
  `/Debt/${id}?confirmDeleteWithPayments=${confirmDeleteWithPayments}`;

export async function deleteDebt(
  debtId: string | number,
  confirmDeleteWithPayments = false
): Promise<DeleteDebtResponseDto> {
  const numericId = Number(debtId);
  if (!debtId || isNaN(numericId) || numericId <= 0) {
    throw new ApiError('معرّف الدين غير صالح أو غير متوفر في السجل.', 400, {
      message: 'A valid debt is required.',
    });
  }
  return httpClient.delete<DeleteDebtResponseDto>(
    deleteDebtPath(numericId, confirmDeleteWithPayments),
    { confirmDeleteWithPayments }
  );
}

/**
 * True only when the backend rejected the delete specifically because the
 * debt has associated payments and a second, explicit confirmation is
 * required (400 + requiresConfirmation=true) — the expected first step of
 * the two-step flow, not a real failure. Callers should check this before
 * falling back to toDeleteDebtErrorMessage.
 */
export function isDeleteDebtRequiresConfirmation(
  error: unknown
): error is ApiError & { body: DeleteDebtResponseDto } {
  if (!(error instanceof ApiError) || error.status !== 400) return false;
  const body = error.body as Partial<DeleteDebtResponseDto> | null;
  return !!body && typeof body === 'object' && body.requiresConfirmation === true;
}

/** Maps deleteDebt errors to user-friendly Arabic messages, incl. known
 * backend business errors. Not meant to be called for the
 * requiresConfirmation case — check isDeleteDebtRequiresConfirmation()
 * first. */
export function toDeleteDebtErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // eslint-disable-next-line no-console
    console.error('[deleteDebt] backend responded with an error:', {
      status: error.status,
      body: error.body,
    });

    const body = error.body as { message?: unknown } | string | null;
    const message =
      typeof body === 'object' && body !== null && typeof body.message === 'string'
        ? body.message
        : typeof body === 'string'
          ? body
          : '';

    if (message.includes('No business found for the current merchant')) {
      return 'لا يوجد نشاط تجاري مرتبط بحسابك. يرجى التواصل مع الدعم.';
    }
    if (message.includes('Debt not found')) {
      return 'تعذر العثور على هذا الدين. قد يكون قد حُذف بالفعل.';
    }
    if (message.includes('A valid debt is required')) {
      return 'معرّف الدين غير صالح.';
    }
    if (message.includes('not authorized to delete this debt')) {
      return 'لا تملك صلاحية حذف هذا الدين.';
    }

    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 408 || error.message === 'TIMEOUT') {
      return 'انتهت مهلة الاتصال بالخادم أثناء حذف الدين. يرجى المحاولة مرة أخرى.';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية حذف هذا الدين.';
    }
    if (error.status === 404) {
      return 'تعذر العثور على هذا الدين.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.';
    }
    return 'تعذر حذف الدين. يرجى المحاولة مرة أخرى.';
  }
  return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
}

/* ---------------------------------------------------------------------- */
/* Local "editable debt" record — bridges a real backend gap.              */
/*                                                                          */
/* GET /api/Customer/getCustomerProfile/{id} (the Financial Activity Log's */
/* data source) returns each transaction's `reference` (the debt number)   */
/* but never the numeric debt `id` that PUT /api/Debt/{id} requires — see  */
/* CustomerProfileTransactionDto in types/customer.ts. There is no lookup  */
/* endpoint to resolve debtNumber -> id either.                            */
/*                                                                          */
/* So the numeric id is captured the one moment the frontend legitimately  */
/* has it — right after createDebt()/updateDebt() succeeds — and cached    */
/* locally keyed by (customerId, debtNumber). The edit icon in the         */
/* Financial Activity Log can then look a debt up by its visible reference */
/* number. Debts created before this feature existed, or on another        */
/* device/browser, simply won't be in this cache — that's a real,          */
/* disclosed limitation until the backend exposes the id directly.         */
/* ---------------------------------------------------------------------- */

export interface EditableDebtRecord {
  id: string;
  debtNumber: string;
  customerId: string;
  amount: number;
  dueDate: string; // yyyy-mm-dd, ready for <input type="date">
  notes: string;
  status: string | null;
  currencyId?: number;
  currencyCode?: string;
}

function editableDebtStorageKey(customerId: string, debtNumber: string): string {
  return `debt-editable:${customerId}:${debtNumber}`;
}

/** Converts an API ISO datetime ("2026-10-15T00:00:00") back to the
 * yyyy-mm-dd shape <input type="date"> needs. */
function toDateOnly(iso: string | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

/**
 * Persists everything needed to re-open the Add Debt screen in edit mode
 * for this debt, using the values just submitted plus whatever the
 * backend echoed back (id/debtNumber/status). Called after both create
 * and update succeed, so the cache always reflects the debt's latest
 * known state.
 */
export function rememberEditableDebt(
  customerId: string,
  values: AddDebtFormValues,
  dto: DebtDto
): void {
  const debtNumber = typeof dto.debtNumber === 'string' ? dto.debtNumber : '';
  const id = dto.id != null ? String(dto.id) : '';
  if (!debtNumber || !id) return; // nothing usable to cache
  try {
    const rawCurrency = dto.currencyId ?? values.currencyId ?? DEFAULT_CURRENCY_ID;
    const currencyConfig = getCurrencyConfig(dto.currencyCode ?? dto.currency ?? values.currencyCode ?? rawCurrency);
    const record: EditableDebtRecord = {
      id,
      debtNumber,
      customerId,
      amount: Number(values.amount) || 0,
      dueDate: values.dueDate,
      notes: values.notes.trim(),
      status: typeof dto.status === 'string' ? dto.status : null,
      currencyId: Number(dto.currencyId ?? values.currencyId ?? currencyConfig.id),
      currencyCode: String(dto.currencyCode ?? dto.currency ?? values.currencyCode ?? currencyConfig.code),
    };
    localStorage.setItem(editableDebtStorageKey(customerId, debtNumber), JSON.stringify(record));
  } catch {
    // Ignore storage failures (e.g. private browsing) — editing this debt
    // later will just fall back to the "not available" message.
  }
}

/** Looks up a previously cached debt by the reference number shown in the
 * Financial Activity Log. Returns null if this debt was never created or
 * edited in this browser (see the module comment above). */
export function getEditableDebt(customerId: string, debtNumber: string): EditableDebtRecord | null {
  if (!customerId || !debtNumber) return null;
  try {
    const raw = localStorage.getItem(editableDebtStorageKey(customerId, debtNumber));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EditableDebtRecord;
    return { ...parsed, dueDate: toDateOnly(parsed.dueDate) || parsed.dueDate };
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------------- */
/* Frontend validation — mirrors the style of validateCustomerFullName /   */
/* validatePaymentAmount elsewhere in the codebase.                        */
/* ---------------------------------------------------------------------- */

export function validateSelectedCustomer(customerId: string): string | null {
  const numeric = Number(customerId);
  if (!customerId || !Number.isFinite(numeric) || numeric <= 0) {
    return 'يجب اختيار عميل صحيح.';
  }
  return null;
}

export function validateDebtAmount(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'يجب أن يكون مبلغ الدين أكبر من صفر.';
  const numeric = Number(trimmed);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 'يجب أن يكون مبلغ الدين أكبر من صفر.';
  }
  return null;
}

export function validateDebtDueDate(value: string): string | null {
  if (!value.trim()) return 'تاريخ الاستحقاق مطلوب.';
  return null;
}

const MAX_NOTES_LENGTH = 2000;

export function validateDebtNotes(value: string): string | null {
  if (value.length > MAX_NOTES_LENGTH) {
    return 'لا يمكن أن تتجاوز الملاحظات 2000 حرف.';
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Customer search — no dedicated "search customer" endpoint exists in    */
/* this project, so per the task instructions this filters the existing   */
/* getCustomers() list client-side by id or phone number rather than      */
/* inventing a new backend route.                                         */
/* ---------------------------------------------------------------------- */

export async function searchCustomersByIdOrPhone(query: string): Promise<CustomerDto[]> {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  const all = await getCustomers();
  return all.filter((customer) => {
    const nameMatch = (customer.fullName || '').toLowerCase().includes(trimmed);
    const phoneMatch = (customer.phoneNumber || '').includes(trimmed);
    const idMatch = (customer.id || '').toLowerCase().includes(trimmed);
    const nationalId = (customer.nationalId || getStoredNationalId(customer.id) || '').toLowerCase();
    const nationalIdMatch = nationalId.includes(trimmed);
    return nameMatch || phoneMatch || idMatch || nationalIdMatch;
  });
}

/** Maps createDebt errors to user-friendly Arabic messages, incl. known backend business errors. */
export function toCreateDebtErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // Diagnostic only — logs the real status/body the backend sent so this
    // can be debugged from the browser console. Every branch below maps to
    // an Arabic message the merchant sees, but none of them expose the raw
    // status/body, so without this the *real* cause of "تعذر تسجيل الدين"
    // (an unhandled status/shape — see the fallback at the bottom of this
    // function) is invisible. Does not change any user-facing behavior.
    // eslint-disable-next-line no-console
    console.error('[createDebt] backend responded with an error:', {
      status: error.status,
      body: error.body,
    });

    const body = error.body as Record<string, unknown> | string | null;
    let message = '';
    if (typeof body === 'object' && body !== null) {
      if (typeof body.message === 'string') message = body.message;
      else if (typeof body.detail === 'string') message = body.detail;
      else if (typeof body.title === 'string' && body.title !== 'One or more validation errors occurred.') message = body.title;
      else if (body.errors && typeof body.errors === 'object') {
        const errorEntries = Object.entries(body.errors as Record<string, string[] | string>);
        const parts: string[] = [];
        for (const [field, errs] of errorEntries) {
          const list = Array.isArray(errs) ? errs : [String(errs)];
          for (const item of list) {
            if (typeof item === 'string' && item.trim()) {
              if (item.toLowerCase().includes('past') || field.toLowerCase().includes('duedate') || item.includes('تاريخ')) {
                parts.push('تاريخ الاستحقاق يجب أن يكون اليوم أو في المستقبل.');
              } else if (item.toLowerCase().includes('greater than zero') || field.toLowerCase().includes('amount')) {
                parts.push('يجب أن يكون مبلغ الدين أكبر من صفر.');
              } else if (field.toLowerCase().includes('customer')) {
                parts.push('العميل المحدد غير صالح.');
              } else {
                parts.push(item);
              }
            }
          }
        }
        if (parts.length > 0) {
          return parts.join(' - ');
        }
      }
    } else if (typeof body === 'string') {
      message = body;
    }

    if (message.includes('No business found for the current merchant')) {
      return 'لا يوجد نشاط تجاري مرتبط بحسابك. يرجى التواصل مع الدعم.';
    }
    if (message.includes('Customer not found')) {
      return 'تعذر العثور على هذا العميل.';
    }
    if (message.toLowerCase().includes('currency')) {
      return 'تعذر تحديد العملة المستخدمة. يرجى المحاولة مرة أخرى أو التواصل مع الدعم.';
    }
    if (message.includes('Could not generate a unique debt number')) {
      return 'تعذر توليد رقم دين فريد. يرجى المحاولة مرة أخرى.';
    }
    if (message.includes('Debt amount must be greater than zero') || message.toLowerCase().includes('amount')) {
      return 'يجب أن يكون مبلغ الدين أكبر من صفر.';
    }
    if (message.toLowerCase().includes('past') || message.toLowerCase().includes('duedate') || message.includes('تاريخ')) {
      return 'تاريخ الاستحقاق يجب أن يكون اليوم أو تاريخاً مستقبلياً.';
    }

    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 400) {
      return message ? message : 'يرجى التحقق من صحة البيانات (مبلغ الدين وتاريخ الاستحقاق في المستقبل).';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية تنفيذ هذا الإجراء.';
    }
    if (error.status === 404) {
      return 'تعذر العثور على البيانات المطلوبة.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.';
    }
    return 'تعذر تسجيل الدين. يرجى المحاولة مرة أخرى.';
  }
  return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
}
// ---------------------------------------------------------------------------
// Send Debt Payment Reminder
// POST /api/Debt/{debtId}/send-reminder
// ---------------------------------------------------------------------------

export interface DebtReminderData {
  debtId: number;
  customerId: number;
  customerName: string;
  telegramChatId: string;
  remainingAmount: number;
  currency: string;
  sentAt: string;
}

export interface DebtReminderResponse {
  isSuccess: boolean;
  message: string;
  data?: DebtReminderData;
}

/**
 * POST /api/Debt/send-reminder
 *
 * Sends a Telegram payment reminder for the customer's outstanding debt.
 * The backend validates: debt ownership, customer existence,
 * Telegram connection, and unpaid status before forwarding
 * the payload to the n8n webhook.
 *
 * The Frontend only needs to supply the customerId; all other
 * data (UserId, BusinessId, TelegramChatId, RemainingAmount)
 * is resolved server-side from the JWT.
 */
export async function sendDebtReminder(customerId: number | string): Promise<DebtReminderResponse> {
  const raw = await httpClient.post<unknown>('/Debt/send-reminder', {
    customerId: Number(customerId),
  });

  // Normalise the response regardless of the wrapper shape the backend returns
  const body = raw as Record<string, unknown>;

  return {
    isSuccess: Boolean(body?.isSuccess ?? true),
    message: String(body?.message ?? 'تم إرسال التذكير بنجاح.'),
    data: body?.data as DebtReminderData | undefined,
  };
}

/**
 * Maps every documented backend error for the send-reminder endpoint
 * into a user-facing Arabic message.
 */
export function toSendReminderErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const serverMsg = typeof err.body === 'object' && err.body !== null
      ? String((err.body as Record<string, unknown>).message ?? (err.body as Record<string, unknown>).title ?? '')
      : String(err.body ?? '');

    // eslint-disable-next-line no-console
    console.error('[sendDebtReminder] ApiError', { status: err.status, body: err.body, serverMsg });

    if (serverMsg.includes('Invalid Debt ID')) {
      return 'معرّف الدين غير صالح.';
    }
    if (serverMsg.includes('No business found')) {
      return 'لم يتم العثور على متجر مرتبط بحسابك.';
    }
    if (serverMsg.includes('does not exist') || serverMsg.includes('does not belong')) {
      return 'الدين غير موجود أو لا يخصّ متجرك.';
    }
    if (serverMsg.includes('Customer not found')) {
      return 'العميل غير موجود.';
    }
    if (serverMsg.includes('not connected to Telegram')) {
      return 'العميل غير مرتبط بحساب تليجرام.';
    }
    if (serverMsg.includes('fully paid')) {
      return 'لا يمكن إرسال تذكير؛ الدين مسدد بالكامل.';
    }
    if (serverMsg.includes('Failed to deliver') || serverMsg.includes('n8n')) {
      return 'فشل إرسال التذكير عبر بوابة الإشعارات. حاول لاحقاً.';
    }
    if (err.status === 408) {
      return 'انتهت مهلة الاتصال بالخادم. تحقق من الاتصال وأعد المحاولة.';
    }
    if (err.status === 0) {
      return 'تعذّر الاتصال بالخادم. تحقق من اتصال الإنترنت.';
    }
    if (err.status === 400) {
      return serverMsg || 'طلب غير صالح. تحقق من بيانات الدين.';
    }
    if (err.status === 401) {
      return 'انتهت صلاحية جلستك. يرجى تسجيل الدخول مجدداً.';
    }
    if (err.status === 403) {
      return 'لا تملك صلاحية تنفيذ هذا الإجراء.';
    }
    if (err.status === 404) {
      return serverMsg || 'تعذّر العثور على الدين أو العميل.';
    }
    if (err.status >= 500) {
      return 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.';
    }
    return serverMsg || 'تعذّر إرسال التذكير. يرجى المحاولة مرة أخرى.';
  }
  // eslint-disable-next-line no-console
  console.error('[sendDebtReminder] Unexpected non-ApiError:', err);
  return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
}
