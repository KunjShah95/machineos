export type Check = (value: string, all: Record<string, string>) => string | null;

export const required = (message: string): Check => (v) => (v.trim() ? null : message);
export const email: Check = (v) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : "Enter an email address like name@company.com.";
export const newPassword: Check = (v) => (v.length >= 10 ? null : "Use at least 10 characters.");
export const samePassword: Check = (v, all) => (v && v === all.password ? null : "The two passwords don't match.");
export const code: Check = (v) => (/^\d{6}$/.test(v) ? null : "Enter the 6 digits from the email.");
export const secondCode: Check = (v) => (/^(\d{6}|[a-z2-7]{10})$/i.test(v.replace(/\s/g, "")) ? null : "Enter the 6 digits from your app, or a backup code.");
export const phone: Check = (v) =>
  /^\+?\d{10,14}$/.test(v.replace(/[\s()-]/g, "")) ? null : "Enter a phone number with at least 10 digits.";
