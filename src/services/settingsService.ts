import { httpClient, ApiError } from '../api/httpClient';

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface VerifyEmailChangeOtpPayload {
  newEmail: string;
  otp: string;
}

export interface BusinessAccountUpdatePayload {
  businessName: string;
  fullName?: string;
  phoneNumber?: string;
  address?: string;
}

export interface SettingsActionResult {
  success: boolean;
  message: string;
}

function extractMessage(body: unknown): string {
  if (!body) return '';
  if (typeof body === 'string') return body;
  if (typeof body === 'object') {
    const obj = body as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
    if (typeof obj.title === 'string' && obj.title.trim()) return obj.title;
    if (obj.errors && typeof obj.errors === 'object') {
      const firstErr = Object.values(obj.errors as Record<string, unknown>).flat()[0];
      if (typeof firstErr === 'string') return firstErr;
    }
  }
  return '';
}

export function toSettingsErrorMessage(error: unknown, fallback = 'حدث خطأ أثناء تنفيذ العملية. يرجى المحاولة مجدداً.'): string {
  if (error instanceof ApiError) {
    if (error.status === 0 || error.message === 'NETWORK_ERROR') {
      return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت.';
    }
    if (error.status === 401) {
      return 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.';
    }
    const serverMsg = extractMessage(error.body);
    if (serverMsg) {
      const lower = serverMsg.toLowerCase();
      if (lower.includes('incorrect password') || lower.includes('invalid password') || lower.includes('wrong password')) {
        return 'كلمة المرور الحالية غير صحيحة.';
      }
      if (lower.includes('invalid otp') || lower.includes('expired') || lower.includes('incorrect code')) {
        return 'رمز التحقق (OTP) غير صحيح أو منتهي الصلاحية.';
      }
      if (lower.includes('already exists') || lower.includes('already in use') || lower.includes('duplicate')) {
        return 'البريد الإلكتروني الجديد مستخدم بالفعل لحساب آخر.';
      }
      return serverMsg;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/**
 * POST /api/Settings/change-password
 */
export async function changePassword(payload: ChangePasswordPayload): Promise<SettingsActionResult> {
  const response = await httpClient.post<unknown>('/Settings/change-password', {
    currentPassword: payload.currentPassword,
    newPassword: payload.newPassword,
    confirmPassword: payload.confirmPassword,
    confirmNewPassword: payload.confirmPassword,
  });
  const msg = extractMessage(response);
  return {
    success: true,
    message: msg || 'تم تغيير كلمة المرور بنجاح!',
  };
}

/**
 * POST /api/Settings/change-email/request-otp
 */
export async function requestEmailChangeOtp(newEmail: string): Promise<SettingsActionResult> {
  const cleanEmail = newEmail.trim();
  const response = await httpClient.post<unknown>('/Settings/change-email/request-otp', {
    newEmail: cleanEmail,
    email: cleanEmail,
  });
  const msg = extractMessage(response);
  return {
    success: true,
    message: msg || 'تم إرسال رمز التحقق إلى البريد الإلكتروني الجديد.',
  };
}

/**
 * POST /api/Settings/change-email/verify-otp
 */
export async function verifyEmailChangeOtp(payload: VerifyEmailChangeOtpPayload): Promise<SettingsActionResult> {
  const cleanEmail = payload.newEmail.trim();
  const cleanOtp = payload.otp.trim();
  const response = await httpClient.post<unknown>('/Settings/change-email/verify-otp', {
    newEmail: cleanEmail,
    email: cleanEmail,
    otp: cleanOtp,
    otpCode: cleanOtp,
    code: cleanOtp,
  });
  const msg = extractMessage(response);
  return {
    success: true,
    message: msg || 'تم تأكيد وتحديث البريد الإلكتروني بنجاح!',
  };
}

/**
 * PUT /api/Settings/business-account
 */
export async function updateBusinessAccount(payload: BusinessAccountUpdatePayload): Promise<SettingsActionResult> {
  const response = await httpClient.put<unknown>('/Settings/business-account', {
    businessName: payload.businessName.trim(),
    fullName: payload.fullName?.trim() || undefined,
    phoneNumber: payload.phoneNumber?.trim() || undefined,
    address: payload.address?.trim() || undefined,
  });
  const msg = extractMessage(response);
  return {
    success: true,
    message: msg || 'تم تحديث بيانات النشاط التجاري والحساب بنجاح.',
  };
}

/* ---------------------------------------------------------------------- */
/* Two-Factor Authentication (2FA) & Account Security                     */
/* ---------------------------------------------------------------------- */

export interface AccountSecurityStatus {
  twoFactorEnabled: boolean;
  authenticatorConfigured: boolean;
  recoveryCodesRemaining: number;
}

export interface AuthenticatorSetupInfo {
  sharedKey: string;
  authenticatorUri: string;
  qrCodeImageBase64?: string;
}

export interface DisableTwoFactorPayload {
  password: string;
  code: string | null;
  recoveryCode: string | null;
}

function unwrapDto(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    return obj.data as Record<string, unknown>;
  }
  if (obj.result && typeof obj.result === 'object' && !Array.isArray(obj.result)) {
    return obj.result as Record<string, unknown>;
  }
  return obj;
}

/**
 * GET /api/account/security
 */
export async function getSecurityStatus(): Promise<AccountSecurityStatus> {
  const raw = await httpClient.get<unknown>('/account/security');
  const dto = unwrapDto(raw);
  return {
    twoFactorEnabled: Boolean(dto.twoFactorEnabled),
    authenticatorConfigured: Boolean(dto.authenticatorConfigured),
    recoveryCodesRemaining: Number(dto.recoveryCodesRemaining) || 0,
  };
}

/**
 * POST /api/account/security/2fa/authenticator/setup
 */
export async function setupAuthenticator(): Promise<AuthenticatorSetupInfo> {
  const raw = await httpClient.post<unknown>('/account/security/2fa/authenticator/setup');
  const dto = unwrapDto(raw);

  const sharedKey = String(
    dto.sharedKey ??
    dto.manualEntryKey ??
    dto.formattedKey ??
    dto.secretKey ??
    dto.key ??
    ''
  ).trim();

  const authenticatorUri = String(
    dto.authenticatorUri ??
    dto.qrCodeUri ??
    dto.otpauthUri ??
    dto.uri ??
    ''
  ).trim();

  const qrCodeImageBase64 =
    typeof dto.qrCodeImageBase64 === 'string'
      ? dto.qrCodeImageBase64
      : typeof dto.qrCodeBase64 === 'string'
      ? dto.qrCodeBase64
      : typeof dto.qrCodeUrl === 'string'
      ? dto.qrCodeUrl
      : undefined;

  return {
    sharedKey,
    authenticatorUri:
      authenticatorUri ||
      (sharedKey ? `otpauth://totp/Watheq?secret=${encodeURIComponent(sharedKey.replace(/\s+/g, ''))}&issuer=Watheq` : ''),
    qrCodeImageBase64,
  };
}

/**
 * POST /api/account/security/2fa/authenticator/verify
 */
export async function verifyAuthenticatorSetup(code: string): Promise<SettingsActionResult> {
  const response = await httpClient.post<unknown>('/account/security/2fa/authenticator/verify', {
    code: code.trim(),
  });
  const msg = extractMessage(response);
  return {
    success: true,
    message: msg || 'تم تفعيل التحقق بخطوتين (2FA) بنجاح!',
  };
}

/**
 * POST /api/account/security/2fa/disable
 */
export async function disableTwoFactor(payload: DisableTwoFactorPayload): Promise<SettingsActionResult> {
  const response = await httpClient.post<unknown>('/account/security/2fa/disable', {
    password: payload.password,
    code: payload.code ? payload.code.trim() : null,
    recoveryCode: payload.recoveryCode ? payload.recoveryCode.trim() : null,
  });
  const msg = extractMessage(response);
  return {
    success: true,
    message: msg || 'تم تعطيل التحقق بخطوتين بنجاح.',
  };
}

/**
 * POST /api/account/security/2fa/recovery-codes/regenerate
 * Security note: Recovery codes are returned in memory only and never logged or persisted to storage.
 */
export async function regenerateRecoveryCodes(): Promise<string[]> {
  const raw = await httpClient.post<unknown>('/account/security/2fa/recovery-codes/regenerate');
  if (Array.isArray(raw)) {
    return raw.map((c) => String(c));
  }
  const dto = unwrapDto(raw);
  const list = dto.recoveryCodes ?? dto.codes ?? dto.items;
  if (Array.isArray(list)) {
    return list.map((c) => String(c));
  }
  return [];
}
