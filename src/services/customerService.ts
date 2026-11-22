import { httpClient, ApiError } from '../api/httpClient';
import { normalizeApiDateString, parseApiDate } from '../lib/dateUtils';
import { isOnline, enqueueOfflineItem } from './offlineSyncService';
import type {
  AddCustomerPayload,
  Customer,
  CustomerDto,
  CustomerProfileDto,
  CustomerCurrencyBalanceDto,
  CustomerProfileTransactionDto,
  CustomerStatus,
  UpdateCustomerPayload,
} from '../types/customer';
import { normalizeCurrencyCode, getCurrencyId } from '../utils/currency';
import { getOutstandingDebtsReport } from './reportService';

/**
 * GET https://whateq.runasp.net/api/customer/getCustomers
 *
 * Fetches every customer belonging to the current merchant.
 * Concurrently fetches outstanding debts from the ledger report to ensure
 * accurate debt balances are displayed even if the backend customer entity
 * returns a default/stale 0 value.
 */
export async function getCustomers(): Promise<CustomerDto[]> {
  try {
    const [response, debtsReport] = await Promise.all([
      httpClient.get<unknown>('/customer/getCustomers'),
      getOutstandingDebtsReport({ pageSize: 1000 }).catch(() => null),
    ]);

    const dtos = extractCustomerDtoList(response).map(normalizeCustomerDto);

    // If debtsReport has items, map outstanding debts to customer IDs and names
    if (debtsReport?.details?.items && debtsReport.details.items.length > 0) {
      const debtMapById = new Map<string, number>();
      const debtMapByName = new Map<string, number>();
      const currencyDebtsById = new Map<string, Map<string, number>>();
      const currencyDebtsByName = new Map<string, Map<string, number>>();

      for (const item of debtsReport.details.items) {
        const remaining = Number(item.remainingAmount ?? item.amount) || 0;
        const curCode = normalizeCurrencyCode(item.currencyCode || (item as unknown as Record<string, unknown>).currency as string || 'ILS');
        if (remaining > 0) {
          if (item.customerId) {
            const cid = String(item.customerId);
            debtMapById.set(cid, (debtMapById.get(cid) || 0) + remaining);
            if (!currencyDebtsById.has(cid)) {
              currencyDebtsById.set(cid, new Map());
            }
            const map = currencyDebtsById.get(cid)!;
            map.set(curCode, (map.get(curCode) || 0) + remaining);
          }
          if (item.customerName) {
            const cname = item.customerName.trim().toLowerCase();
            debtMapByName.set(cname, (debtMapByName.get(cname) || 0) + remaining);
            if (!currencyDebtsByName.has(cname)) {
              currencyDebtsByName.set(cname, new Map());
            }
            const map = currencyDebtsByName.get(cname)!;
            map.set(curCode, (map.get(curCode) || 0) + remaining);
          }
        }
      }

      for (const c of dtos) {
        const reportDebt =
          debtMapById.get(String(c.id)) ??
          (c.fullName ? debtMapByName.get(c.fullName.trim().toLowerCase()) : undefined);

        if (reportDebt !== undefined && reportDebt > 0) {
          if (c.totalDebt <= 0) {
            c.totalDebt = reportDebt;
          }
          if (!c.currentBalance || c.currentBalance <= 0) {
            c.currentBalance = reportDebt;
          }
          if (!c.status || c.status === 'paid' || c.status === '0') {
            c.status = 'active_debt';
          }
        }

        // If c.balances is missing or has no active entries, populate from report
        const hasActiveBalances = Array.isArray(c.balances) && c.balances.some(b => (b.currentBalance ?? 0) > 0 || (b.totalDebt ?? 0) > 0);
        if (!hasActiveBalances) {
          const curMap =
            currencyDebtsById.get(String(c.id)) ??
            (c.fullName ? currencyDebtsByName.get(c.fullName.trim().toLowerCase()) : undefined);

          if (curMap && curMap.size > 0) {
            c.balances = Array.from(curMap.entries()).map(([code, amt]) => ({
              currencyId: getCurrencyId(code),
              currencyCode: code,
              totalDebt: amt,
              totalPaid: 0,
              currentBalance: amt,
            }));
          }
        }
      }
    }

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('watheq_cached_customers', JSON.stringify(dtos));
      } catch (err) {
        void err;
      }
    }

    return dtos;
  } catch {
    try {
      const response = await httpClient.get<unknown>('/customer/getCustomers');
      const list = extractCustomerDtoList(response).map(normalizeCustomerDto);
      if (typeof window !== 'undefined') {
        localStorage.setItem('watheq_cached_customers', JSON.stringify(list));
      }
      return list;
    } catch {
      if (typeof window !== 'undefined') {
        const cached = localStorage.getItem('watheq_cached_customers');
        if (cached) {
          try {
            return JSON.parse(cached);
          } catch (err) {
            void err;
          }
        }
      }
      return [];
    }
  }
}

/**
 * GET https://whateq.runasp.net/api/Customer/searchCustomer
 *
 * Searches for customers by Name or PhoneNumber.
 */
export async function searchCustomer(query: string): Promise<CustomerDto[]> {
  const q = encodeURIComponent(query.trim());

  if (!isOnline()) {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('watheq_cached_customers');
      if (cached) {
        try {
          const list: CustomerDto[] = JSON.parse(cached);
          const lower = query.trim().toLowerCase();
          return list.filter(
            (c) =>
              c.fullName?.toLowerCase().includes(lower) ||
              c.phoneNumber?.includes(lower) ||
              c.nationalId?.includes(lower)
          );
        } catch (err) {
          void err;
        }
      }
    }
    return [];
  }

  try {
    const response = await httpClient.get<unknown>(`/Customer/searchCustomer?query=${q}`);
    return extractCustomerDtoList(response).map(normalizeCustomerDto);
  } catch {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('watheq_cached_customers');
      if (cached) {
        try {
          const list: CustomerDto[] = JSON.parse(cached);
          const lower = query.trim().toLowerCase();
          return list.filter(
            (c) =>
              c.fullName?.toLowerCase().includes(lower) ||
              c.phoneNumber?.includes(lower) ||
              c.nationalId?.includes(lower)
          );
        } catch (err) {
          void err;
        }
      }
    }
    return [];
  }
}

function extractCustomerDtoList(response: unknown): unknown[] {
  if (Array.isArray(response)) return response;
  if (response && typeof response === 'object') {
    const obj = response as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data;
    if (obj.data && typeof obj.data === 'object' && Array.isArray((obj.data as Record<string, unknown>).data)) {
      return (obj.data as Record<string, unknown>).data as unknown[];
    }
    if (Array.isArray(obj.result)) return obj.result;
  }
  return [];
}

/**
 * Single-object counterpart to extractCustomerDtoList above, for endpoints
 * that return one customer (addCustomer / updateCustomer) instead of a
 * list. Unwraps the same possible ApiResponse-style envelopes
 * (`{ data: {...} }` / `{ result: {...} }`) before falling back to
 * treating the response itself as the DTO.
 *
 * This was the actual cause of the "add customer succeeds, then the page
 * goes blank" bug: addCustomer/updateCustomer used to hand the raw
 * response straight to mapCustomerDtoToCustomer without this unwrap step.
 * If the backend ever wraps that response in one of these envelopes,
 * `dto.fullName` is undefined, and `dto.fullName.trim()` inside
 * mapCustomerDtoToCustomer throws — uncaught, that crashes the whole React
 * tree to a blank screen (there's no error boundary), which a refresh
 * "fixes" only because it remounts fresh and re-fetches via the already-
 * normalized getCustomers(). Normalizing here the same way closes that gap
 * without changing anything for the (also valid) case where the backend
 * already returns a bare object.
 */
function extractCustomerDtoObject(response: unknown): unknown {
  if (response && typeof response === 'object' && !Array.isArray(response)) {
    const obj = response as Record<string, unknown>;
    const rootTelegramLink =
      obj.telegramLink ??
      obj.TelegramLink ??
      obj.telegramBotLink ??
      obj.TelegramBotLink ??
      obj.link ??
      obj.Link ??
      obj.botLink ??
      obj.BotLink;

    if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
      const dataObj = { ...(obj.data as Record<string, unknown>) };
      if (rootTelegramLink && !dataObj.telegramLink && !dataObj.TelegramLink) {
        dataObj.telegramLink = rootTelegramLink;
      }
      return dataObj;
    }
    if (obj.result && typeof obj.result === 'object' && !Array.isArray(obj.result)) {
      const resultObj = { ...(obj.result as Record<string, unknown>) };
      if (rootTelegramLink && !resultObj.telegramLink && !resultObj.TelegramLink) {
        resultObj.telegramLink = rootTelegramLink;
      }
      return resultObj;
    }
  }
  return response;
}

/**
 * The doc's sample response shows numeric `id`/`phoneNumber` values and a
 * nullable `address`, while `CustomerDto` declares them as strings. Rather
 * than loosening the shared type (and risking silent bugs elsewhere), the
 * raw JSON is normalized to the declared contract at this one boundary.
 */
export function getStoredNationalId(customerId: string): string {
  if (!customerId || typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(`customer-national-id:${customerId}`) ?? '';
  } catch {
    return '';
  }
}

export function setStoredNationalId(customerId: string, value: string): void {
  if (!customerId || typeof window === 'undefined') return;
  try {
    localStorage.setItem(`customer-national-id:${customerId}`, value);
  } catch {
    // Ignore storage failures
  }
}

export function getStoredTotalPaid(customerId: string): number {
  if (!customerId || typeof window === 'undefined') return 0;
  try {
    const val = localStorage.getItem(`customer-total-paid:${customerId}`);
    return val ? Number(val) || 0 : 0;
  } catch {
    return 0;
  }
}

export function setStoredTotalPaid(customerId: string, value: number): void {
  if (!customerId || typeof window === 'undefined') return;
  try {
    localStorage.setItem(`customer-total-paid:${customerId}`, String(value));
  } catch {
    // Ignore storage failures
  }
}

function normalizeCustomerDto(raw: unknown): CustomerDto {
  const r = (raw ?? {}) as Record<string, unknown>;

  // Check multi-currency balances array if returned
  let balancesDebt = 0;
  const rawBalances = Array.isArray(r.balances)
    ? r.balances
    : Array.isArray(r.Balances)
      ? r.Balances
      : Array.isArray(r.currencyBalances)
        ? r.currencyBalances
        : Array.isArray(r.CurrencyBalances)
          ? r.CurrencyBalances
          : Array.isArray(r.currencySummary)
            ? r.currencySummary
            : null;

  let normalizedBalances: CustomerCurrencyBalanceDto[] | undefined;
  if (rawBalances && rawBalances.length > 0) {
    normalizedBalances = rawBalances.map((b) => {
      const item = (b ?? {}) as Record<string, unknown>;
      const rawCurr =
        item.currencyCode ??
        item.CurrencyCode ??
        item.currency ??
        item.Currency ??
        item.currencyId ??
        item.CurrencyId;
      const code = normalizeCurrencyCode(rawCurr);
      const id = Number(item.currencyId ?? item.CurrencyId) || getCurrencyId(code);
      const bDebt = Number(item.totalDebt ?? item.TotalDebt ?? item.debt ?? item.Debt ?? item.amount ?? item.Amount) || 0;
      const bBalance = Number(item.currentBalance ?? item.CurrentBalance ?? item.balance ?? item.Balance ?? bDebt) || 0;
      const bPaid = Number(item.totalPaid ?? item.TotalPaid ?? item.paid ?? item.Paid) || 0;
      balancesDebt += (bBalance > 0 ? bBalance : bDebt);
      return {
        currencyId: id,
        currencyCode: code,
        totalDebt: bDebt,
        totalPaid: bPaid,
        currentBalance: bBalance,
      };
    });
  } else {
    // Check if returned as an object / dictionary of balances (e.g. { ILS: 120, USD: 50, EUR: 30 })
    const candidateObj =
      (r.balances && typeof r.balances === 'object' && !Array.isArray(r.balances) ? r.balances : null) ||
      (r.Balances && typeof r.Balances === 'object' && !Array.isArray(r.Balances) ? r.Balances : null) ||
      (r.currencyDebts && typeof r.currencyDebts === 'object' ? r.currencyDebts : null) ||
      (r.debtsByCurrency && typeof r.debtsByCurrency === 'object' ? r.debtsByCurrency : null);

    if (candidateObj) {
      const parsedFromObj: CustomerCurrencyBalanceDto[] = [];
      for (const [key, val] of Object.entries(candidateObj as Record<string, unknown>)) {
        const code = normalizeCurrencyCode(key);
        if (typeof val === 'number') {
          if (val > 0) {
            parsedFromObj.push({
              currencyId: getCurrencyId(code),
              currencyCode: code,
              totalDebt: val,
              totalPaid: 0,
              currentBalance: val,
            });
            balancesDebt += val;
          }
        } else if (val && typeof val === 'object') {
          const vObj = val as Record<string, unknown>;
          const d = Number(vObj.totalDebt ?? vObj.debt ?? vObj.amount ?? 0) || 0;
          const p = Number(vObj.totalPaid ?? vObj.paid ?? 0) || 0;
          const b = Number(vObj.currentBalance ?? vObj.balance ?? d) || 0;
          if (d > 0 || b > 0 || p > 0) {
            parsedFromObj.push({
              currencyId: Number(vObj.currencyId) || getCurrencyId(code),
              currencyCode: code,
              totalDebt: d,
              totalPaid: p,
              currentBalance: b,
            });
            balancesDebt += (b > 0 ? b : d);
          }
        }
      }
      if (parsedFromObj.length > 0) {
        normalizedBalances = parsedFromObj;
      }
    }

    // Check if returned as flat properties (e.g. debtILS, debtUSD, debtEUR or totalDebtILS, totalDebtUSD, etc.)
    if (!normalizedBalances || normalizedBalances.length === 0) {
      const flatCurrencies: Array<{ code: 'ILS' | 'USD' | 'EUR' | 'JOD'; keys: string[] }> = [
        { code: 'ILS', keys: ['debtILS', 'totalDebtILS', 'balanceILS', 'currentBalanceILS', 'ilsDebt', 'ils'] },
        { code: 'USD', keys: ['debtUSD', 'totalDebtUSD', 'balanceUSD', 'currentBalanceUSD', 'usdDebt', 'usd'] },
        { code: 'EUR', keys: ['debtEUR', 'totalDebtEUR', 'balanceEUR', 'currentBalanceEUR', 'eurDebt', 'eur'] },
        { code: 'JOD', keys: ['debtJOD', 'totalDebtJOD', 'balanceJOD', 'currentBalanceJOD', 'jodDebt', 'jod'] },
      ];

      const flatBalances: CustomerCurrencyBalanceDto[] = [];
      for (const cur of flatCurrencies) {
        for (const k of cur.keys) {
          const val = Number(r[k] ?? r[k.toLowerCase()] ?? r[k.toUpperCase()]);
          if (!isNaN(val) && val > 0) {
            flatBalances.push({
              currencyId: getCurrencyId(cur.code),
              currencyCode: cur.code,
              totalDebt: val,
              totalPaid: 0,
              currentBalance: val,
            });
            balancesDebt += val;
            break;
          }
        }
      }
      if (flatBalances.length > 0) {
        normalizedBalances = flatBalances;
      }
    }
  }

  const directDebt = Number(
    r.totalDebt ??
    r.TotalDebt ??
    r.currentBalance ??
    r.CurrentBalance ??
    r.debt ??
    r.Debt ??
    r.totalDebts ??
    r.TotalDebts ??
    r.remainingAmount ??
    r.RemainingAmount ??
    r.totalRemaining ??
    r.TotalRemaining ??
    r.outstandingDebt ??
    r.OutstandingDebt ??
    r.balance ??
    r.Balance ??
    0
  ) || 0;

  const totalDebt = directDebt > 0 ? directDebt : balancesDebt;

  const totalPaid = Number(
    r.totalPaid ??
    r.TotalPaid ??
    r.paid ??
    r.Paid ??
    r.totalPayments ??
    r.TotalPayments ??
    0
  ) || 0;

  const currentBalance = Number(
    r.currentBalance ??
    r.CurrentBalance ??
    totalDebt
  ) || 0;

  const nationalId = (r.nationalId ?? r.NationalId ?? r.nationalOrCrId ?? r.NationalOrCrId) != null
    ? String(r.nationalId ?? r.NationalId ?? r.nationalOrCrId ?? r.NationalOrCrId).trim()
    : '';

  const rawStatus = String(r.status ?? r.Status ?? r.accountStatus ?? r.AccountStatus ?? '').trim();

  return {
    id: String(r.id ?? r.customerId ?? r.Id ?? r.CustomerId ?? ''),
    fullName: typeof (r.fullName ?? r.FullName ?? r.name ?? r.Name) === 'string'
      ? String(r.fullName ?? r.FullName ?? r.name ?? r.Name)
      : '',
    phoneNumber: (r.phoneNumber ?? r.PhoneNumber ?? r.phone ?? r.Phone) != null
      ? String(r.phoneNumber ?? r.PhoneNumber ?? r.phone ?? r.Phone)
      : '',
    address: typeof (r.address ?? r.Address) === 'string'
      ? String(r.address ?? r.Address)
      : '',
    nationalId,
    totalDebt,
    totalPaid,
    currentBalance,
    balances: normalizedBalances,
    status: rawStatus,
    createdAt: normalizeApiDateString(
      typeof (r.createdAt ?? r.CreatedAt) === 'string' ? String(r.createdAt ?? r.CreatedAt) : ''
    ),
    isTelegramLinked: Boolean(r.isTelegramLinked ?? r.IsTelegramLinked),
    telegramLink: String(
      r.telegramLink ??
      r.TelegramLink ??
      r.telegramBotLink ??
      r.TelegramBotLink ??
      r.link ??
      r.Link ??
      r.botLink ??
      r.BotLink ??
      ''
    ).trim() || undefined,
  };
}

/** Maps getCustomers errors to user-friendly Arabic messages (section 11 of the API doc). */
export function toGetCustomersErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية عرض قائمة العملاء.';
    }
    if (error.status === 408 || error.message === 'TIMEOUT') {
      return 'انتهت مهلة الاتصال بالخادم أثناء جلب العملاء. يرجى المحاولة مرة أخرى.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.';
    }
    return 'تعذر جلب قائمة العملاء. يرجى المحاولة مرة أخرى.';
  }
  return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
}

/**
 * GET https://whateq.runasp.net/api/Customer/getCustomerProfile/{customerId}
 *
 * Fetches the full profile of a single customer for the authenticated
 * merchant: basic info, current balance, total debt/paid, and the complete
 * transaction history (newest-first, each with a running balance). Per the
 * confirmed API contract, `customerId` is sent as a route parameter only
 * (never in the body or as a query parameter), and the backend derives the
 * UserId from the JWT (attached automatically by httpClient) — the
 * frontend does not send userId.
 */
export async function getCustomerProfile(customerId: string): Promise<CustomerProfileDto> {
  const response = await httpClient.get<unknown>(`/Customer/getCustomerProfile/${customerId}`);
  // Same envelope-unwrap as extractCustomerDtoObject (used by addCustomer/
  // updateCustomer above): if the backend wraps this response in
  // `{ data: {...} }` / `{ result: {...} }`, normalizing the raw envelope
  // directly (as this used to do) makes every field read as empty/0, so the
  // screen falls back to its placeholder text instead of the real
  // customer's data. Unwrapping first fixes that.
  const profile = normalizeCustomerProfileDto(extractCustomerDtoObject(response));

  // HACK: The backend's getCustomerProfile endpoint doesn't return the `isTelegramLinked` 
  // status, but the `getCustomers` list endpoint DOES. 
  // We search for this customer in the list to populate the true telegram status.
  try {
    if (profile.phoneNumber) {
      const listCustomers = await getCustomers();
      const listCustomer = listCustomers.find(c => String(c.id) === String(customerId));
      if (listCustomer) {
        profile.isTelegramLinked = listCustomer.isTelegramLinked;
      }
    }
  } catch (err) {
    console.error('[getCustomerProfile] Failed to fetch isTelegramLinked fallback:', err);
  }

  return profile;
}

/**
 * The doc's sample response shows a numeric `id`, while the rest of this
 * codebase treats customer ids as strings (see `normalizeCustomerDto`
 * above) — normalized the same way at this boundary for consistency.
 */
function normalizeCustomerProfileDto(raw: unknown): CustomerProfileDto {
  const r = (raw ?? {}) as Record<string, unknown>;
  const rawTransactions = Array.isArray(r.transactions)
    ? r.transactions
    : Array.isArray(r.Transactions)
      ? r.Transactions
      : [];
  const normalizedTransactions = rawTransactions.map(normalizeCustomerProfileTransaction);

  const customerId = String(r.id ?? r.customerId ?? r.Id ?? r.CustomerId ?? '');

  // 1. Direct fields from backend (handling PascalCase, lowercase, and alternative names)
  const directTotalPaid = Number(
    r.totalPaid ??
    r.TotalPaid ??
    r.paidAmount ??
    r.PaidAmount ??
    r.totalPaidAmount ??
    r.TotalPaidAmount ??
    r.paid ??
    r.Paid ??
    r.totalPayments ??
    r.TotalPayments
  );

  // 2. Sum of all payment transactions from the transactions history
  const sumFromTransactions = normalizedTransactions.reduce((acc, tx) => {
    const typeStr = String(tx.type || '').toLowerCase();
    const isPayment =
      typeStr.includes('payment') ||
      typeStr.includes('pay') ||
      typeStr.includes('دفعة') ||
      typeStr.includes('سداد');
    if (isPayment) {
      return acc + (Number(tx.amount) || 0);
    }
    return acc;
  }, 0);

  const totalDebt = Number(
    r.totalDebt ??
    r.TotalDebt ??
    r.debt ??
    r.Debt ??
    r.totalDebts ??
    r.TotalDebts ??
    0
  ) || 0;

  const currentBalance = Number(
    r.currentBalance ??
    r.CurrentBalance ??
    0
  );

  // 3. Difference between totalDebt and currentBalance (if debt was partially or fully paid off)
  const differentialPaid =
    totalDebt > 0 && currentBalance >= 0 && totalDebt > currentBalance
      ? totalDebt - currentBalance
      : 0;

  // 4. Stored totalPaid in local cache
  const storedPaid = getStoredTotalPaid(customerId);

  // Effective total paid: take the most accurate positive value
  const effectiveTotalPaid = Math.max(
    !isNaN(directTotalPaid) && directTotalPaid > 0 ? directTotalPaid : 0,
    sumFromTransactions,
    differentialPaid,
    storedPaid
  );

  // 5. Multi-Currency balances array from backend
  const rawBalances = Array.isArray(r.balances)
    ? r.balances
    : Array.isArray(r.Balances)
      ? r.Balances
      : [];

  const normalizedBalances: CustomerCurrencyBalanceDto[] = rawBalances.map((b) => {
    const item = (b ?? {}) as Record<string, unknown>;
    const rawCurr =
      item.currencyCode ??
      item.CurrencyCode ??
      item.currency ??
      item.Currency ??
      item.currencyId ??
      item.CurrencyId;
    const code = normalizeCurrencyCode(rawCurr);
    const id = Number(item.currencyId ?? item.CurrencyId) || getCurrencyId(code);
    return {
      currencyId: id,
      currencyCode: code,
      totalDebt: Number(item.totalDebt ?? item.TotalDebt) || 0,
      totalPaid: Number(item.totalPaid ?? item.TotalPaid) || 0,
      currentBalance: Number(item.currentBalance ?? item.CurrentBalance) || 0,
    };
  });

  return {
    id: customerId,
    fullName: typeof (r.fullName ?? r.FullName) === 'string' ? String(r.fullName ?? r.FullName) : '',
    phoneNumber: (r.phoneNumber ?? r.PhoneNumber) != null ? String(r.phoneNumber ?? r.PhoneNumber) : '',
    address: typeof (r.address ?? r.Address) === 'string' ? String(r.address ?? r.Address) : '',
    currentBalance: currentBalance,
    totalDebt: totalDebt,
    totalPaid: effectiveTotalPaid,
    createdAt: normalizeApiDateString(
      typeof (r.createdAt ?? r.CreatedAt) === 'string' ? String(r.createdAt ?? r.CreatedAt) : ''
    ),
    isTelegramLinked: Boolean(r.isTelegramLinked ?? r.IsTelegramLinked),
    balances: normalizedBalances.length > 0 ? normalizedBalances : undefined,
    transactions: normalizedTransactions,
  };
}

function normalizeCustomerProfileTransaction(raw: unknown): CustomerProfileTransactionDto {
  const r = (raw ?? {}) as Record<string, unknown>;
  const rawId =
    r.id ??
    r.Id ??
    r.debtId ??
    r.DebtId ??
    r.paymentId ??
    r.PaymentId ??
    r.transactionId ??
    r.TransactionId ??
    r.referenceId ??
    r.ReferenceId;

  const rawMethod =
    r.paymentMethod ??
    r.PaymentMethod ??
    r.paymentMethodName ??
    r.PaymentMethodName ??
    r.method ??
    r.Method ??
    r.paymentType ??
    r.PaymentType;

  let paymentMethod: string | null = null;
  if (typeof rawMethod === 'string' || typeof rawMethod === 'number') {
    paymentMethod = String(rawMethod);
  } else if (typeof rawMethod === 'object' && rawMethod !== null) {
    const obj = rawMethod as Record<string, unknown>;
    const val = obj.name ?? obj.Name ?? obj.value ?? obj.id;
    if (typeof val === 'string' || typeof val === 'number') {
      paymentMethod = String(val);
    }
  }

  const refStr = String(
    r.reference ??
    r.Reference ??
    r.receiptNumber ??
    r.ReceiptNumber ??
    r.debtNumber ??
    r.DebtNumber ??
    ''
  );
  const digitsFromRef = Number(refStr.replace(/\D/g, '')) || 0;
  const parsedId = Number(rawId) || digitsFromRef || 0;

  const rawDueDate = r.dueDate ?? r.DueDate ?? r.nextDueDate ?? r.NextDueDate;
  const dueDate = rawDueDate ? normalizeApiDateString(String(rawDueDate)) : null;

  const rawInvoiceId = r.invoiceId ?? r.InvoiceId;
  const invoiceId = rawInvoiceId != null && !isNaN(Number(rawInvoiceId)) ? Number(rawInvoiceId) : null;

  return {
    id: parsedId,
    type: typeof (r.type ?? r.Type) === 'string' ? String(r.type ?? r.Type) : '',
    date: normalizeApiDateString(
      typeof (r.date ?? r.Date) === 'string' ? String(r.date ?? r.Date) : ''
    ),
    dueDate,
    amount: Number(r.amount ?? r.Amount) || 0,
    description:
      typeof (r.description ?? r.Description ?? r.notes ?? r.Notes ?? r.reason ?? r.Reason) === 'string'
        ? String(
            (r.description === 'POS Debt Checkout' && (r.notes || r.Notes || r.reason || r.Reason))
              ? (r.notes || r.Notes || r.reason || r.Reason)
              : (r.description ?? r.Description ?? r.notes ?? r.Notes ?? r.reason ?? r.Reason)
          )
        : '',
    reference: typeof (r.reference ?? r.Reference) === 'string' ? String(r.reference ?? r.Reference) : '',
    balance: Number(r.balance ?? r.Balance ?? r.runningBalance ?? r.RunningBalance) || 0,
    ...(() => {
      const rawCurr =
        r.currencyCode ??
        r.CurrencyCode ??
        r.currency ??
        r.Currency ??
        r.currencyId ??
        r.CurrencyId;
      const code = normalizeCurrencyCode(rawCurr);
      const id = Number(r.currencyId ?? r.CurrencyId) || getCurrencyId(code);
      return { currencyCode: code, currencyId: id };
    })(),
    status: (r.status ?? r.Status) != null ? String(r.status ?? r.Status) : null,
    paymentMethod,
    invoiceId,
  };
}

/**
 * Maps the real CustomerProfileDto to the app's local UI model (Customer).
 * Mirrors `mapCustomerDtoToCustomer` below: the profile doesn't carry
 * `type`/`nationalOrCrId` either (the backend has no such fields), so
 * those get the same sane defaults rather than fabricated data. Status is
 * derived from `currentBalance` (the true outstanding balance) rather than
 * `totalDebt`, since a customer can have debt transactions that were fully
 * paid off.
 */
export function mapCustomerProfileToCustomer(dto: CustomerProfileDto): Customer {
  const hasOutstandingBalance = dto.currentBalance > 0 || dto.totalDebt > 0;

  const hasOverdueDebt = Array.isArray(dto.transactions) && dto.transactions.some((tx) => {
    const isDebt =
      String(tx.type || '').toLowerCase().includes('debt') ||
      String(tx.type || '').includes('دين');
    if (!isDebt) return false;
    const statusStr = String(tx.status || '').toLowerCase();
    if (statusStr.includes('overdue') || statusStr.includes('متأخر')) return true;
    if (tx.dueDate) {
      const due = parseApiDate(tx.dueDate);
      if (!isNaN(due.getTime()) && due.getTime() < Date.now() && tx.balance > 0) {
        return true;
      }
    }
    return false;
  });

  const status: CustomerStatus = hasOverdueDebt
    ? 'overdue'
    : hasOutstandingBalance
      ? 'active_debt'
      : 'paid';

  const statusLabel = hasOverdueDebt
    ? 'متأخر'
    : hasOutstandingBalance
      ? 'دين نشط'
      : 'تم السداد';

  return {
    id: dto.id,
    name: dto.fullName,
    type: 'individual',
    typeLabel: 'عميل أفراد',
    nationalOrCrId: '',
    totalDebt: dto.totalDebt,
    totalPaid: dto.totalPaid,
    status,
    statusLabel,
    avatarLetter: dto.fullName.trim().charAt(0) || 'ع',
    avatarBg: 'bg-rose-100 text-rose-600',
    phone: dto.phoneNumber,
    address: dto.address,
    registrationDate: dto.createdAt,
    isTelegramLinked: dto.isTelegramLinked,
    balances: dto.balances,
  };
}

/** Maps getCustomerProfile errors to user-friendly Arabic messages. */
export function toGetCustomerProfileErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 408 || error.message === 'TIMEOUT') {
      return 'انتهت مهلة الاتصال بالخادم أثناء جلب ملف العميل. يرجى المحاولة مرة أخرى.';
    }
    if (error.status === 400) {
      return 'معرّف العميل غير صالح.';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية عرض ملف هذا العميل.';
    }
    if (error.status === 404) {
      return 'تعذر العثور على بيانات هذا العميل.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.';
    }
    return 'تعذر جلب بيانات العميل. يرجى المحاولة مرة أخرى.';
  }
  return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
}

/**
 * PUT https://whateq.runasp.net/api/Customer/updateCustomer/{customerId}
 *
 * Updates a customer's name, phone, and address. `customerId` is sent in
 * the URL only (never the body). The backend derives UserId from the JWT
 * (attached automatically by httpClient), and does not accept
 * BusinessId/totalDebt/totalPaid/createdAt in this request — only
 * fullName/phoneNumber/address are sent, per the confirmed API contract.
 */
export async function updateCustomer(
  customerId: string | number,
  payload: UpdateCustomerPayload
): Promise<CustomerDto> {
  const body: Record<string, unknown> = {
    fullName: payload.fullName.trim(),
    phoneNumber: payload.phoneNumber.trim(),
    address: payload.address && payload.address.trim() ? payload.address.trim() : null,
  };
  if (payload.nationalId !== undefined && payload.nationalId !== null) {
    body.nationalId = payload.nationalId.trim() || null;
  }
  const response = await httpClient.put<unknown>(`/Customer/updateCustomer/${customerId}`, body);
  return normalizeCustomerDto(extractCustomerDtoObject(response));
}

/**
 * POST https://whateq.runasp.net/api/customer/addCustomer
 *
 * Creates a new customer under the current merchant's business. Only
 * fullName/phoneNumber/address are sent — the backend derives the
 * UserId/BusinessId from the JWT (attached automatically by httpClient)
 * and assigns TotalDebt/TotalPaid/CreatedAt itself, per the confirmed API
 * contract. `address` is omitted from the request body entirely when not
 * provided, matching the documented "or don't send the field at all" case.
 */
export async function addCustomer(payload: AddCustomerPayload): Promise<CustomerDto> {
  const body: Record<string, unknown> = {
    fullName: payload.fullName.trim(),
    nationalId: payload.nationalId?.trim() || null,
    phoneNumber: payload.phoneNumber?.trim() || null,
    initialDebt:
      payload.initialDebt !== undefined && payload.initialDebt !== null && !isNaN(Number(payload.initialDebt))
        ? Number(payload.initialDebt)
        : null,
    address: payload.address?.trim() || null,
  };

  const optimisticCustomer: CustomerDto = {
    id: `offline-cust-${Date.now()}`,
    fullName: payload.fullName.trim(),
    phoneNumber: payload.phoneNumber?.trim() || '',
    nationalId: payload.nationalId?.trim() || '',
    address: payload.address?.trim() || '',
    totalDebt: Number(payload.initialDebt) || 0,
    totalPaid: 0,
    currentBalance: Number(payload.initialDebt) || 0,
    createdAt: new Date().toISOString(),
    isOfflinePending: true,
  };

  const appendToLocalCache = (cust: CustomerDto) => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('watheq_cached_customers');
        const list: CustomerDto[] = raw ? JSON.parse(raw) : [];
        list.unshift(cust);
        localStorage.setItem('watheq_cached_customers', JSON.stringify(list));
      } catch (err) {
        void err;
      }
    }
  };

  if (!isOnline()) {
    enqueueOfflineItem({
      type: 'ADD_CUSTOMER',
      title: `إضافة عميل: ${payload.fullName.trim()}`,
      endpoint: '/Customer/addCustomer',
      method: 'POST',
      payload: body,
      localOptimisticData: optimisticCustomer as unknown as Record<string, unknown>,
    });
    appendToLocalCache(optimisticCustomer);
    return optimisticCustomer;
  }

  try {
    const response = await httpClient.post<unknown>('/Customer/addCustomer', body);
    const normalized = normalizeCustomerDto(extractCustomerDtoObject(response));
    appendToLocalCache(normalized);
    return normalized;
  } catch (err: unknown) {
    if (err instanceof ApiError && (err.status === 0 || err.message === 'NETWORK_ERROR')) {
      enqueueOfflineItem({
        type: 'ADD_CUSTOMER',
        title: `إضافة عميل: ${payload.fullName.trim()}`,
        endpoint: '/Customer/addCustomer',
        method: 'POST',
        payload: body,
        localOptimisticData: optimisticCustomer as unknown as Record<string, unknown>,
      });
      appendToLocalCache(optimisticCustomer);
      return optimisticCustomer;
    }
    throw err;
  }
}

/**
 * DELETE https://whateq.runasp.net/api/customer/deleteCustomer/{customerId}
 *
 * Deletes a customer belonging to the current merchant. `customerId` is
 * sent as a route parameter only — no request body. The backend verifies
 * the current user and the customer's business before deleting, per the
 * confirmed API contract.
 */
export async function deleteCustomer(customerId: string | number): Promise<void> {
  const cleanId = String(customerId).trim();
  await httpClient.delete<unknown>(`/Customer/deleteCustomer/${encodeURIComponent(cleanId)}`);
}

/** Maps deleteCustomer errors to user-friendly Arabic messages. */
export function toDeleteCustomerErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم لإتمام الحذف. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 408 || error.message === 'TIMEOUT') {
      return 'انتهت مهلة الاتصال بالخادم أثناء حذف العميل. يرجى المحاولة مرة أخرى.';
    }
    if (error.status === 400) {
      return 'لا يمكن حذف هذا العميل نظراً لوجود ديون أو معاملات مسجلة عليه في الخادم.';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية حذف هذا العميل.';
    }
    if (error.status === 404) {
      return 'تعذر العثور على بيانات هذا العميل في قاعدة البيانات.';
    }
    if (error.status === 409) {
      return 'لا يمكن حذف العميل لوجود ارتباطات أو معاملات نشطة.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم أثناء حذف العميل (قد يرتبط بسجلات مالية نشطة). يرجى المحاولة لاحقاً.';
    }
    return 'تعذر حذف العميل. يرجى المحاولة مرة أخرى.';
  }
  return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
}

/**
 * Client-side mirror of the backend's fullName rules (section 6 of the API
 * doc), so the Add/Edit Customer forms can show inline errors before
 * hitting the network. Returns an Arabic error message, or null when valid.
 */
export function validateCustomerFullName(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'اسم العميل مطلوب.';
  if (trimmed.length < 2) return 'اسم العميل يجب ألا يقل عن حرفين.';
  if (trimmed.length > 150) return 'اسم العميل طويل جداً (الحد الأقصى 150 حرفاً).';
  return null;
}

/**
 * Parses any incoming phone number string into country code ('970' | '972') and 9-digit local number.
 */
export function parseCustomerPhone(rawPhone: string | null | undefined): {
  countryCode: '970' | '972';
  localNumber: string;
} {
  if (!rawPhone) {
    return { countryCode: '970', localNumber: '' };
  }
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('972')) {
    const rest = digits.slice(3).replace(/^0+/, '');
    return { countryCode: '972', localNumber: rest.slice(0, 9) };
  }
  if (digits.startsWith('970')) {
    const rest = digits.slice(3).replace(/^0+/, '');
    return { countryCode: '970', localNumber: rest.slice(0, 9) };
  }
  // Old format with leading 0 (e.g. 059... or 052...)
  if (digits.startsWith('0')) {
    const rest = digits.replace(/^0+/, '');
    return { countryCode: '970', localNumber: rest.slice(0, 9) };
  }
  return { countryCode: '970', localNumber: digits.slice(0, 9) };
}

/**
 * Formats country code and 9-digit local number into an international phone string (e.g. +970599123456).
 */
export function formatFullCustomerPhone(
  countryCode: '970' | '972' | string,
  localNumber: string
): string {
  const cleanLocal = localNumber.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
  if (!cleanLocal) return '';
  const cleanCode = countryCode.replace(/\D/g, '') || '970';
  return `+${cleanCode}${cleanLocal}`;
}

/**
 * Client-side validation for customer local phoneNumber: exactly 9 digits.
 */
export function validateCustomerPhoneNumber(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'رقم الجوال مطلوب.';

  const cleanDigits = trimmed.replace(/\D/g, '');
  // Valid if 9 digits (local number) or 12 digits (with 970 / 972 prefix)
  if (
    cleanDigits.length === 9 ||
    ((cleanDigits.startsWith('970') || cleanDigits.startsWith('972')) && cleanDigits.length === 12)
  ) {
    return null;
  }

  return 'رقم الجوال يجب أن يتكون من 9 أرقام (مثال: 59XXXXXXX).';
}

/** Client-side mirror of the backend's address rule (section 8): optional, up to 300 characters. */
export function validateCustomerAddress(value: string): string | null {
  if (value.trim().length > 300) return 'العنوان طويل جداً (الحد الأقصى 300 حرف).';
  return null;
}

/**
 * Validation for national ID: exactly 9 digits.
 */
export function validateCustomerNationalId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'رقم الهوية الوطنية / السجل التجاري مطلوب.';
  if (!/^\d{9}$/.test(trimmed)) {
    return 'رقم الهوية يجب أن يتكون من 9 أرقام.';
  }
  return null;
}

/**
 * Validation for optional initial debt balance.
 */
export function validateCustomerInitialDebt(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return 'يرجى إدخال مبلغ صحيح لرصيد المديونية بالأرقام فقط.';
  }
  if (num < 0) {
    return 'رصيد المديونية الافتتاحي لا يمكن أن يكون سالباً.';
  }
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return 'رصيد المديونية يجب ألا يتجاوز منزلتين عشريتين (مثال: 150.50).';
  }
  return null;
}

/**
 * Maps the real backend Customer DTO (returned by addCustomer) to the
 * app's local UI model. The DTO only carries a subset of the fields the
 * table/details UI displays (no `type`/`nationalOrCrId`, since the backend
 * doesn't have them), so those are given sane defaults rather than
 * fabricated data.
 */
export function mapCustomerDtoToCustomer(dto: CustomerDto, index?: number): Customer {
  const safeFullName = (dto?.fullName ?? '').trim();
  const totalDebt = Number(dto?.totalDebt) || 0;
  const totalPaid = Number(dto?.totalPaid) || 0;
  const balancesHaveDebt =
    Array.isArray(dto?.balances) &&
    dto.balances.some((b) => (b.currentBalance ?? 0) > 0 || (b.totalDebt ?? 0) > 0);
  const hasDebt = totalDebt > 0 || (Number(dto?.currentBalance) || 0) > 0 || balancesHaveDebt;
  const rawId = dto?.id != null ? String(dto.id) : '';

  // Format sequential ID as fallback
  const sequentialId = index !== undefined
    ? String(index + 1).padStart(4, '0')
    : '0001';

  // Use real nationalId from backend, or locally stored ID, or fallback sequential ID
  const displayNationalId = (dto.nationalId && dto.nationalId.trim())
    ? dto.nationalId.trim()
    : (getStoredNationalId(rawId) || sequentialId);

  // Derive status from backend dto if provided, otherwise derive from hasDebt
  let status: CustomerStatus = hasDebt ? 'active_debt' : 'paid';
  let statusLabel = hasDebt ? 'دين نشط' : 'تم السداد';

  if (dto.status) {
    const s = dto.status.toLowerCase();
    if (s.includes('overdue') || s.includes('متأخر') || s === '2') {
      status = 'overdue';
      statusLabel = 'متأخر';
    } else if (s.includes('active') || s.includes('نشط') || s === '1') {
      status = 'active_debt';
      statusLabel = 'دين نشط';
    } else if (s.includes('paid') || s.includes('سداد') || s === '0') {
      status = 'paid';
      statusLabel = 'تم السداد';
    }
  }

  return {
    id: dto.id,
    name: dto.fullName,
    type: 'individual',
    typeLabel: 'عميل أفراد',
    nationalOrCrId: displayNationalId,
    totalDebt: totalDebt,
    totalPaid: totalPaid,
    status: status,
    statusLabel: statusLabel,
    avatarLetter: safeFullName.charAt(0) || 'ع',
    avatarBg: 'bg-rose-100 text-rose-600',
    phone: dto.phoneNumber,
    address: dto.address,
    registrationDate: dto.createdAt,
    isTelegramLinked: dto.isTelegramLinked,
    balances: dto.balances,
  };
}

/** True when the backend rejected the update because the phone number is already used by another customer. */
export function isDuplicatePhoneNumberError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  const body = error.body as { message?: unknown } | string | null;
  const message =
    typeof body === 'object' && body !== null && typeof body.message === 'string'
      ? body.message
      : typeof body === 'string'
        ? body
        : '';
  return message.includes('A customer with this phone number already exists');
}

export interface ParsedCustomerApiError {
  fieldErrors: {
    fullName?: string;
    nationalId?: string;
    phoneNumber?: string;
    initialDebt?: string;
  };
  generalMessage: string;
}

/**
 * Translates known backend error messages to friendly Arabic, or returns
 * the original backend message if it's already in Arabic or an unmapped message.
 */
export function translateBackendCustomerMessage(msg: string): string {
  const trimmed = msg.trim();
  if (!trimmed) return '';

  // If message already contains Arabic characters, preserve it as-is
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return trimmed;
  }

  const lower = trimmed.toLowerCase();

  // Phone number duplicates or formats
  if (
    lower.includes('customer with this phone number already exists') ||
    lower.includes('phone number already exists') ||
    lower.includes('phone number is already registered') ||
    lower.includes('duplicate phone')
  ) {
    return 'يوجد عميل آخر مسجل بنفس رقم الجوال.';
  }
  if (lower.includes('phone') && (lower.includes('invalid') || lower.includes('format') || lower.includes('digits') || lower.includes('length'))) {
    return 'صيغة رقم الجوال غير صحيحة (يجب أن يتكون من 9 أرقام).';
  }
  if (lower.includes('phone') && lower.includes('required')) {
    return 'رقم الجوال مطلوب.';
  }

  // National ID duplicates or formats
  if (
    lower.includes('customer with this national') ||
    lower.includes('national id already exists') ||
    lower.includes('national id is already registered') ||
    lower.includes('nationalid already exists') ||
    lower.includes('duplicate national')
  ) {
    return 'يوجد عميل آخر مسجل بنفس رقم الهوية الوطنية.';
  }
  if (lower.includes('national') && (lower.includes('invalid') || lower.includes('format') || lower.includes('digits') || lower.includes('length'))) {
    return 'رقم الهوية غير صحيح (يجب أن يتكون من 9 أرقام).';
  }
  if (lower.includes('national') && lower.includes('required')) {
    return 'رقم الهوية الوطنية مطلوب.';
  }

  // Name validation
  if (lower.includes('fullname') || lower.includes('full name') || lower.includes('customer name')) {
    if (lower.includes('required')) return 'اسم العميل مطلوب.';
    if (lower.includes('length') || lower.includes('least') || lower.includes('short')) return 'اسم العميل يجب ألا يقل عن حرفين.';
    if (lower.includes('long')) return 'اسم العميل طويل جداً (الحد الأقصى 150 حرفاً).';
    return 'اسم العميل غير صحيح.';
  }

  // Initial Debt
  if (lower.includes('initialdebt') || lower.includes('initial debt') || lower.includes('debt')) {
    if (lower.includes('negative') || lower.includes('greater') || lower.includes('zero')) {
      return 'رصيد المديونية الافتتاحي لا يمكن أن يكون بالسالب.';
    }
    return 'قيمة رصيد المديونية غير صحيحة.';
  }

  if (lower.includes('no business found for the current merchant')) {
    return 'لا يوجد نشاط تجاري مرتبط بحسابك. يرجى التواصل مع الدعم.';
  }

  if (lower.includes('unauthorized') || lower.includes('invalid token')) {
    return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
  }

  // Fallback: return the raw message from backend
  return trimmed;
}

/**
 * Extracts and maps field errors and general error messages returned by
 * the backend (such as ASP.NET ProblemDetails, ValidationProblemDetails,
 * or custom API errors) for Add Customer.
 */
export function parseAddCustomerApiError(error: unknown): ParsedCustomerApiError {
  const result: ParsedCustomerApiError = {
    fieldErrors: {},
    generalMessage: '',
  };

  if (!(error instanceof ApiError)) {
    result.generalMessage = 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
    return result;
  }

  if (error.status === 0) {
    result.generalMessage = 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    return result;
  }
  if (error.status === 401) {
    result.generalMessage = 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    return result;
  }
  if (error.status >= 500) {
    result.generalMessage = 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.';
    return result;
  }

  const body = error.body;
  let directMessage = '';

  if (typeof body === 'string' && body.trim()) {
    directMessage = body.trim();
  } else if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;

    // 1. Check ASP.NET ValidationProblemDetails `errors` map or array
    if (b.errors && typeof b.errors === 'object') {
      if (Array.isArray(b.errors)) {
        const first = b.errors.find((e) => typeof e === 'string' && e.trim());
        if (first) directMessage = first;
      } else {
        const errMap = b.errors as Record<string, unknown>;
        for (const [key, val] of Object.entries(errMap)) {
          const lowerKey = key.toLowerCase();
          const rawMsg = Array.isArray(val) ? val[0] : (typeof val === 'string' ? val : '');
          if (!rawMsg || typeof rawMsg !== 'string') continue;

          const translated = translateBackendCustomerMessage(rawMsg);
          if (lowerKey.includes('phone')) {
            result.fieldErrors.phoneNumber = translated;
          } else if (lowerKey.includes('national')) {
            result.fieldErrors.nationalId = translated;
          } else if (lowerKey.includes('name')) {
            result.fieldErrors.fullName = translated;
          } else if (lowerKey.includes('debt')) {
            result.fieldErrors.initialDebt = translated;
          } else {
            if (!directMessage) directMessage = translated;
          }
        }
      }
    }

    // 2. Check message, detail, result.message, or title
    if (!directMessage) {
      if (typeof b.message === 'string' && b.message.trim()) {
        directMessage = b.message.trim();
      } else if (typeof b.detail === 'string' && b.detail.trim()) {
        directMessage = b.detail.trim();
      } else if (
        b.result &&
        typeof b.result === 'object' &&
        typeof (b.result as Record<string, unknown>).message === 'string' &&
        ((b.result as Record<string, unknown>).message as string).trim()
      ) {
        directMessage = ((b.result as Record<string, unknown>).message as string).trim();
      } else if (
        typeof b.title === 'string' &&
        b.title.trim() &&
        b.title !== 'One or more validation errors occurred.'
      ) {
        directMessage = b.title.trim();
      }
    }
  }

  if (directMessage) {
    const translated = translateBackendCustomerMessage(directMessage);
    const lower = directMessage.toLowerCase();

    // Route direct message to a field if it mentions the field name
    if (lower.includes('phone') || directMessage.includes('جوال') || directMessage.includes('هاتف')) {
      if (!result.fieldErrors.phoneNumber) {
        result.fieldErrors.phoneNumber = translated;
      }
    } else if (lower.includes('national') || directMessage.includes('هوية') || directMessage.includes('سجل')) {
      if (!result.fieldErrors.nationalId) {
        result.fieldErrors.nationalId = translated;
      }
    } else if (lower.includes('fullname') || lower.includes('full name') || directMessage.includes('اسم العميل')) {
      if (!result.fieldErrors.fullName) {
        result.fieldErrors.fullName = translated;
      }
    } else if (lower.includes('debt') || directMessage.includes('دين') || directMessage.includes('مديونية')) {
      if (!result.fieldErrors.initialDebt) {
        result.fieldErrors.initialDebt = translated;
      }
    }

    result.generalMessage = translated;
  }

  // If no general message was extracted, pick the first field error or a fallback
  if (!result.generalMessage) {
    const firstFieldErr = Object.values(result.fieldErrors)[0];
    if (firstFieldErr) {
      result.generalMessage = firstFieldErr;
    } else if (error.status === 400) {
      result.generalMessage = 'يرجى التحقق من البيانات المدخلة والمحاولة مرة أخرى.';
    } else if (error.status === 403) {
      result.generalMessage = 'لا تملك صلاحية إضافة عملاء في هذا المتجر.';
    } else if (error.status === 404) {
      result.generalMessage = 'لا يوجد نشاط تجاري مرتبط بحسابك. يرجى التواصل مع الدعم.';
    } else if (error.status === 409) {
      result.generalMessage = 'يوجد عميل مسجل مسبقاً بهذه البيانات.';
    } else {
      result.generalMessage = 'تعذر إضافة العميل. يرجى المحاولة مرة أخرى.';
    }
  }

  return result;
}

/** Maps updateCustomer errors to user-friendly Arabic messages. */
export function toUpdateCustomerErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 408 || error.message === 'TIMEOUT') {
      return 'استغرقت الاستجابة وقتاً طويلاً من الخادم. يرجى المحاولة مرة أخرى.';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية تعديل بيانات هذا العميل.';
    }
    if (error.status === 404) {
      return 'تعذر العثور على بيانات هذا العميل.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.';
    }

    // Use parseAddCustomerApiError logic to extract exact message
    const parsed = parseAddCustomerApiError(error);
    if (parsed.generalMessage && parsed.generalMessage !== 'يرجى التحقق من البيانات المدخلة والمحاولة مرة أخرى.') {
      return parsed.generalMessage;
    }

    return 'يرجى التحقق من البيانات المدخلة والمحاولة مرة أخرى.';
  }
  return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
}

/** Maps addCustomer errors to user-friendly Arabic messages matching backend response data. */
export function toAddCustomerErrorMessage(error: unknown): string {
  return parseAddCustomerApiError(error).generalMessage;
}

/**
 * Options for generating a Telegram link.
 * linkType uses friendly names internally; the service maps them to backend enum integers:
 *   'Customer' → 0, 'Merchant' → 1
 */
export interface GenerateTelegramLinkOptions {
  linkType?: 'Customer' | 'Merchant';
  sendViaWhatsApp?: boolean;
  forceRefresh?: boolean;
}

/** In-flight promises map to deduplicate concurrent requests (e.g. React StrictMode / double renders) */
const inFlightTelegramRequests = new Map<string, Promise<GenerateTelegramLinkResponse>>();
/** Short-lived cache (15s) to prevent double sending if component remounts rapidly */
const recentTelegramLinkCache = new Map<string, { data: GenerateTelegramLinkResponse; timestamp: number }>();
const TELEGRAM_LINK_CACHE_TTL_MS = 15000;

/**
 * Structured response from POST /api/Telegram/link/generate
 * matching the backend's actual JSON schema.
 */
export interface GenerateTelegramLinkResponse {
  success: boolean;
  customerId: number | null;
  telegramLink: string;
  message: string;
  linkType: number;            // 0 = Customer, 1 = Merchant
  whatsAppSent: boolean;
}

// /** Maps our friendly linkType name to the backend's integer enum value. */
// const LINK_TYPE_MAP: Record<'Customer' | 'Merchant', number> = {
//   Customer: 0,
//   Merchant: 1,
// };

/**
 * POST https://whateq.runasp.net/api/Telegram/link/generate
 *
 * Generates a Telegram bot linking URL for a customer or merchant.
 *
 * Backend contract:
 * - linkType is an integer enum (0 = Customer, 1 = Merchant).
 * - customerId is required (> 0) when linkType = 0 (Customer).
 * - customerId must NOT be sent when linkType = 1 (Merchant).
 * - sendViaWhatsApp defaults to false if omitted.
 * - userId / businessId are never sent; they are derived from JWT.
 *
 * Returns the full structured response so callers can inspect
 * `whatsAppSent` independently from `success`.
 */
async function sendGenerateTelegramLinkPayload(
  payload: Record<string, unknown>,
  customerId?: string | number,
  isMerchant?: boolean
): Promise<GenerateTelegramLinkResponse> {
  console.log('[getTelegramLink] Sending payload:', payload);
  const response = await httpClient.post<unknown>(`/Telegram/link/generate`, payload);
  console.log('[getTelegramLink] API Response:', response);

  // --- Parse the structured response ---
  const r = (response && typeof response === 'object' ? response : {}) as Record<string, unknown>;

  // Handle case where response is a JSON string
  let parsed = r;
  if (typeof response === 'string') {
    try {
      parsed = JSON.parse(response.replace(/^"|"$/g, '').trim()) as Record<string, unknown>;
    } catch {
      // If parsing fails, try to use the raw string as the link
      const cleanString = (response as string).replace(/^"|"$/g, '').trim();
      if (cleanString.startsWith('http') || cleanString.includes('t.me')) {
        return {
          success: true,
          customerId: customerId ? Number(customerId) : null,
          telegramLink: cleanString,
          message: 'تم إنشاء رابط Telegram بنجاح.',
          linkType: isMerchant ? 1 : 0,
          whatsAppSent: false,
        };
      }
      parsed = {};
    }
  }

  // Handle nested data/result wrappers
  const data = (parsed.data ?? parsed.result ?? parsed) as Record<string, unknown>;

  // Extract telegramLink — try multiple possible field names for robustness
  const telegramLink =
    String(data.telegramLink ?? data.TelegramLink ??
      data.telegramBotLink ?? data.TelegramBotLink ??
      data.link ?? data.Link ??
      data.url ?? data.Url ?? '');

  if (!telegramLink) {
    console.error('[getTelegramLink] No telegramLink in response:', response);
    throw new Error('Invalid response format for Telegram link: ' + JSON.stringify(response));
  }

  const rawLinkType = data.linkType ?? data.LinkType;
  const parsedLinkType =
    typeof rawLinkType === 'number'
      ? rawLinkType
      : String(rawLinkType).toLowerCase() === 'merchant'
      ? 1
      : 0;

  return {
    success: Boolean(data.success ?? data.Success ?? true),
    customerId: data.customerId != null ? Number(data.customerId) : null,
    telegramLink,
    message: String(data.message ?? data.Message ?? 'تم إنشاء رابط Telegram بنجاح.'),
    linkType: parsedLinkType,
    whatsAppSent: Boolean(data.whatsAppSent ?? data.WhatsAppSent ?? false),
  };
}

/**
 * POST https://whateq.runasp.net/api/Telegram/link/generate
 *
 * Generates a Telegram bot linking URL for a customer or merchant.
 * Direct numeric enum (0 = Customer, 1 = Merchant) is used per the documented contract.
 * Fully deduplicated to prevent duplicate WhatsApp messages on double renders or StrictMode.
 */
export async function getTelegramLink(
  customerId?: string | number,
  options?: GenerateTelegramLinkOptions
): Promise<GenerateTelegramLinkResponse> {
  const isMerchant = options?.linkType === 'Merchant';
  const sendViaWhatsApp = options?.sendViaWhatsApp ?? false;
  const numericLinkType = isMerchant ? 1 : 0;
  const targetId = isMerchant ? 'merchant' : String(customerId ?? '');
  const requestKey = `${numericLinkType}:${targetId}:${Boolean(sendViaWhatsApp)}`;

  // 1. Check recent cache to prevent re-sending WhatsApp on immediate repeated renders
  if (!options?.forceRefresh) {
    const cached = recentTelegramLinkCache.get(requestKey);
    if (cached && (Date.now() - cached.timestamp < TELEGRAM_LINK_CACHE_TTL_MS)) {
      console.log('[getTelegramLink] Returning cached result to prevent duplicate WhatsApp sends:', requestKey);
      return cached.data;
    }
  }

  // 2. Check in-flight requests: if identical request is already running, return existing promise
  const existingInFlight = inFlightTelegramRequests.get(requestKey);
  if (existingInFlight) {
    console.log('[getTelegramLink] Reusing in-flight request for key:', requestKey);
    return existingInFlight;
  }

  const payload: Record<string, unknown> = {
    linkType: numericLinkType,
    LinkType: numericLinkType,
    sendViaWhatsApp,
    SendViaWhatsApp: sendViaWhatsApp,
  };

  if (!isMerchant) {
    if (customerId !== undefined && customerId !== null && customerId !== '') {
      payload.customerId = Number(customerId);
      payload.CustomerId = Number(customerId);
    }
  }

  const executeRequest = async (): Promise<GenerateTelegramLinkResponse> => {
    try {
      const result = await sendGenerateTelegramLinkPayload(payload, customerId, isMerchant);
      recentTelegramLinkCache.set(requestKey, { data: result, timestamp: Date.now() });
      return result;
    } finally {
      inFlightTelegramRequests.delete(requestKey);
    }
  };

  const promise = executeRequest();
  inFlightTelegramRequests.set(requestKey, promise);
  return promise;
}

/**
 * POST https://whateq.runasp.net/api/Telegram/link/generate
 *
 * Convenience wrapper that generates a Telegram link for the current merchant
 * (linkType = 1). CustomerId is omitted per backend specification.
 */
export async function getMerchantTelegramLink(
  sendViaWhatsApp: boolean = false
): Promise<GenerateTelegramLinkResponse> {
  return getTelegramLink(undefined, {
    linkType: 'Merchant',
    sendViaWhatsApp,
  });
}

/**
 * POST https://whateq.runasp.net/api/Telegram/link/regenerate
 * 
 * Regenerates the Telegram bot linking URL for an already linked customer.
 */
export async function regenerateTelegramLink(customerId: string): Promise<string> {
  // Invalidate any cached link for this customer
  const custPrefix = `0:${customerId}:`;
  for (const k of recentTelegramLinkCache.keys()) {
    if (k.startsWith(custPrefix)) {
      recentTelegramLinkCache.delete(k);
    }
  }
  try {
    const response = await httpClient.post<unknown>(`/Telegram/link/regenerate`, { customerId: Number(customerId) });
    console.log('[regenerateTelegramLink] API Response:', response);
    
    if (typeof response === 'string') {
      const cleanString = response.replace(/^"|"$/g, '').trim();
      if (cleanString.startsWith('http') || cleanString.includes('t.me')) {
          return cleanString;
      }
      try {
        const parsed = JSON.parse(cleanString);
        if (parsed.telegramBotLink) return parsed.telegramBotLink;
        if (parsed.telegramLink) return parsed.telegramLink;
        if (parsed.link) return parsed.link;
        if (parsed.url) return parsed.url;
      } catch (e) {
        return cleanString;
      }
    }
    
    const checkObj = (obj: any): string | null => {
        if (!obj || typeof obj !== 'object') return null;
        if (typeof obj.telegramBotLink === 'string') return obj.telegramBotLink;
        if (typeof obj.telegramLink === 'string') return obj.telegramLink;
        if (typeof obj.link === 'string') return obj.link;
        if (typeof obj.url === 'string') return obj.url;
        return null;
    };

    let link = checkObj(response);
    if (!link && response && typeof response === 'object') {
        const resObj = response as any;
        link = checkObj(resObj.data) || checkObj(resObj.result);
    }
    
    if (link) return link;
    
    console.error('[regenerateTelegramLink] Unrecognized response format:', response);
    throw new Error('Invalid response format for Telegram link: ' + JSON.stringify(response));
  } catch (err) {
    console.error('[regenerateTelegramLink] API Call Failed:', err);
    throw err;
  }
}

/**
 * DELETE https://whateq.runasp.net/api/Telegram/unlink/{customerId}
 * 
 * Unlinks a customer's Telegram account.
 */
export async function unlinkTelegram(customerId: string): Promise<void> {
  await httpClient.delete<unknown>(`/Telegram/unlink/${encodeURIComponent(customerId)}`);
}

/**
 * Maps Telegram link generation / regeneration errors to clear Arabic messages
 * without exposing raw JSON payloads or English generic fallbacks.
 */
export function toTelegramLinkErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية إنشاء أو تجديد رابط تيليجرام.';
    }
    if (error.status === 408 || error.message === 'TIMEOUT') {
      return 'انتهت مهلة الاتصال بالخادم أثناء إنشاء رابط تيليجرام. يرجى المحاولة مرة أخرى.';
    }
    if (error.status === 429) {
      return 'تم إرسال طلبات كثيرة مؤقتاً. يرجى الانتظار لحظات ثم المحاولة مرة أخرى.';
    }

    const parsed = parseAddCustomerApiError(error);
    if (
      parsed.generalMessage &&
      parsed.generalMessage !== 'تعذر إضافة العميل. يرجى المحاولة مرة أخرى.' &&
      parsed.generalMessage !== 'يرجى التحقق من البيانات المدخلة والمحاولة مرة أخرى.'
    ) {
      if (parsed.generalMessage === 'لا يوجد نشاط تجاري مرتبط بحسابك. يرجى التواصل مع الدعم.' && error.status === 404) {
        return 'تعذر العثور على العميل أو خدمة الربط.';
      }
      return parsed.generalMessage;
    }

    if (error.status === 400) {
      return 'بيانات طلب الربط غير صالحة. تحقق من بيانات العميل وأعد المحاولة.';
    }
    if (error.status === 404) {
      return 'تعذر العثور على العميل أو رابط الربط المطلوب.';
    }
    if (error.status === 409) {
      return 'الحساب مربوط بالفعل أو توجد محاولة ربط قيد التنفيذ.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم أثناء إنشاء رابط تيليجرام. يرجى المحاولة لاحقاً.';
    }
    return 'تعذر إنشاء رابط تيليجرام. يرجى المحاولة مرة أخرى.';
  }

  if (error instanceof Error && /[\u0600-\u06FF]/.test(error.message)) {
    return error.message;
  }

  return 'حدث خطأ غير متوقع أثناء جلب رابط تيليجرام. يرجى المحاولة مرة أخرى.';
}

/**
 * Maps Telegram unlink errors to clear Arabic messages.
 */
export function toTelegramUnlinkErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return 'تعذر الاتصال بالخادم لإلغاء ربط تيليجرام. يرجى التحقق من الإنترنت والمحاولة مرة أخرى.';
    }
    if (error.status === 408 || error.message === 'TIMEOUT') {
      return 'انتهت مهلة الاتصال بالخادم أثناء إلغاء ربط تيليجرام. يرجى المحاولة مرة أخرى.';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    if (error.status === 403) {
      return 'لا تملك صلاحية إلغاء ربط حساب تيليجرام لهذا العميل.';
    }
    if (error.status === 404) {
      return 'حساب تيليجرام غير مرتبط بالفعل أو تعذر العثور على العميل.';
    }
    if (error.status >= 500) {
      return 'حدث خطأ في الخادم أثناء إلغاء ربط تيليجرام. يرجى المحاولة لاحقاً.';
    }
    return 'تعذر فك ربط تيليجرام. يرجى المحاولة مرة أخرى.';
  }
  return 'تعذر فك ربط تيليجرام. يرجى المحاولة لاحقاً.';
}
