export function sanitizePhone10(value: string): string {
  return value.replace(/\D/g, '').slice(0, 10);
}

export function isValidPhone10(value: string): boolean {
  return /^\d{10}$/.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export interface PasswordCheck {
  label: string;
  passed: boolean;
}

export function getPasswordChecks(password: string): PasswordCheck[] {
  return [
    { label: '8+ chars', passed: password.length >= 8 },
    { label: 'Uppercase', passed: /[A-Z]/.test(password) },
    { label: 'Lowercase', passed: /[a-z]/.test(password) },
    { label: 'Number', passed: /\d/.test(password) },
    { label: 'Special (@#$!)', passed: /[^A-Za-z0-9]/.test(password) },
  ];
}

export function isStrongPassword(password: string): boolean {
  return getPasswordChecks(password).every((c) => c.passed);
}
