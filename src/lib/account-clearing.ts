import { isSuperAdmin } from "./super-admin";

export const accountKey = (email: string) => email.toLowerCase().trim();

export function normalizeClearSelection(emails: string[]): string[] {
  const selected = [...new Set(emails.map(accountKey))];
  if (!selected.length || selected.length > 500 || selected.some(email => !email || isSuperAdmin(email))) {
    throw new Error("Select deleted user accounts only.");
  }
  return selected;
}

export function excludeClearedAccounts<T extends { email: string }>(accounts: T[], cleared: string[]): T[] {
  const removed = new Set(cleared.map(accountKey));
  return accounts.filter(account => !removed.has(accountKey(account.email)));
}