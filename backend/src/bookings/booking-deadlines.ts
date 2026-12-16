export const OWNER_APPROVAL_WINDOW_MS = 2 * 60 * 60 * 1_000;
export const OWNER_PAYMENT_WINDOW_MS = 15 * 60 * 1_000;

export function ownerApprovalDeadline(now: Date): Date {
  return new Date(now.getTime() + OWNER_APPROVAL_WINDOW_MS);
}

export function ownerPaymentDeadline(now: Date): Date {
  return new Date(now.getTime() + OWNER_PAYMENT_WINDOW_MS);
}

export function isDeadlineOpen(deadline: Date | null | undefined, now: Date): boolean {
  return deadline instanceof Date && deadline.getTime() > now.getTime();
}
