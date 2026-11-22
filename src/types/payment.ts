/**
 * Types for the Register Payment API — POST /api/Debt/registerPayment.
 * The endpoint works at the customer level (not a specific debt): the
 * backend automatically distributes the payment across the customer's
 * outstanding debts, ordered by DueDate, then CreatedAt, then Id.
 */

/**
 * PaymentMethod enum values as documented:
 *   1 = Cash, 2 = BankTransfer, 3 = CreditCard.
 * The UI works with the friendly string form; PAYMENT_METHOD_TO_NUMERIC
 * in paymentService.ts is the single place that maps to the wire value.
 * (There is no "wallet" method in the real API — only these three.)
 */
export type PaymentMethod = 'cash' | 'bank_transfer' | 'credit_card';

/** The three payment methods this form supports, in display order. */
export const PAYMENT_METHOD_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'نقدي (Cash)' },
  { value: 'bank_transfer', label: 'تحويل بنكي' },
  { value: 'credit_card', label: 'محفظة' },
];

/**
 * Local form state for the New Payment page. `receiptFile` is only ever
 * attached to the multipart request when present — the endpoint accepts
 * it as an optional file (see paymentService.ts:buildRegisterPaymentFormData).
 */
export interface NewPaymentFormState {
  amount: string;
  method: PaymentMethod;
  currencyId?: number;
  currencyCode?: string;
  currency?: string;
  debtId?: number | string;
  paymentDate?: string;
  receiptNumber?: string;
  notes: string;
  receiptFile: File | null;
}

/**
 * A single debt affected by a payment, as returned inside
 * RegisterPaymentResponseDto.affectedDebts.
 */
export interface AffectedDebtDto {
  debtId: number;
  paidAmount: number;
  remainingAmount: number;
  status: string;
}

/**
 * Real backend response shape from POST /api/Debt/registerPayment.
 * `totalPaid`/`totalRemaining` reflect the customer's totals across ALL
 * debts after this payment was distributed — the same numbers
 * getCustomerProfile would show on a fresh fetch.
 */
export interface RegisterPaymentResponseDto {
  paymentId?: number | string;
  customerId: number;
  paymentAmount: number;
  paymentDate: string;
  receiptImageUrl: string | null;
  totalPaid: number;
  totalRemaining: number;
  affectedDebts: AffectedDebtDto[];
  isOfflinePending?: boolean;
}

/**
 * Real backend response shape from DELETE /api/Payment/{id}.
 * `totalDebt` is the customer's total remaining debt across all debts,
 * already recalculated by the backend after the payment was removed.
 */
export interface DeletePaymentResponseDto {
  paymentId: number;
  customerId: number;
  debtId: number;
  totalDebt: number;
}

/**
 * Request body for PUT /api/Payment/{id}.
 * Only `newAmount` is sent in the body.
 */
export interface UpdatePaymentRequestDto {
  newAmount: number;
}

/**
 * Single debt affected by payment update in UpdatePaymentResponseDto.affectedDebts.
 */
export interface UpdatePaymentAffectedDebtDto {
  debtId: number;
  paidAmount: number;
  remainingAmount: number;
  status: string;
}

/**
 * Real backend response shape from PUT /api/Payment/{id}.
 */
export interface UpdatePaymentResponseDto {
  paymentId: number;
  customerId: number;
  debtId: number;
  oldAmount: number;
  newAmount: number;
  totalDebt: number;
  affectedDebts: UpdatePaymentAffectedDebtDto[];
}

/**
 * Navigation state passed to NewPaymentScreen when editing an existing payment.
 */
export interface EditingPaymentState {
  paymentId: number;
  amount: number;
  currency?: string;
  currencyCode?: string;
  currencyId?: number;
  debtId?: number | string;
  customerId?: string;
  customerFullName?: string;
  date?: string;
  method?: string;
  notes?: string;
}

/**
 * Query parameters for GET /api/Payment/history
 */
export interface PaymentHistoryQueryParams {
  paymentMethod?: number | PaymentMethod | string;
  status?: number | string;
  fromDate?: string;
  toDate?: string;
  userId?: string;
  currencyId?: number;
  currencyCode?: string;
}

/**
 * Shape of individual payment history item returned from backend
 */
export interface PaymentHistoryItemDto {
  id?: number | string;
  paymentId?: number | string;
  customerId?: number | string;
  customerName?: string;
  amount: number;
  currency?: string;
  currencyCode?: string;
  currencyId?: number;
  paymentDate?: string;
  date?: string;
  paymentMethod?: number | string | null;
  method?: string;
  status?: string;
  receiptNumber?: string;
  receiptImageUrl?: string | null;
  receiptImage?: string | null;
  notes?: string | null;
}

/**
 * Result returned by getPaymentHistory service function
 */
export interface PaymentHistoryResult {
  items: PaymentHistoryItemDto[];
  totalCount: number;
  totalAmount: number;
  fromApi: boolean;
  status: number;
  error?: string | null;
}

