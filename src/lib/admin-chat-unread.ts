import { useEffect, useState } from "react";
import { getCloudToken, getSession } from "./demo-auth";
import { adminGetUnreadChatCountFn, adminMarkChatReadFn } from "./chat.functions";
import { withTimeout } from "./async";

const POLL_MS = 5000;
const listeners = new Set<() => void>();
let count = 0;

function setCount(next: number) {
  const safe = Math.max(0, Math.trunc(next));
  if (count === safe) return;
  count = safe;
  listeners.forEach(listener => listener());
}

export function clearAdminUnreadChatCount() {
  setCount(0);
}

export async function refreshAdminUnreadChatCount() {
  const token = getCloudToken();
  if (!token || getSession()?.role !== "admin") return;
  try {
    const result = await withTimeout(adminGetUnreadChatCountFn({ data: { token } }));
    if (result.ok) setCount(result.count);
  } catch {
    // Keep the last known count when the network is slow or unavailable.
  }
}

export async function markAdminChatRead(userEmail: string) {
  const token = getCloudToken();
  const email = userEmail.toLowerCase().trim();
  if (!token || !email || getSession()?.role !== "admin") return;
  try {
    const result = await withTimeout(adminMarkChatReadFn({ data: { token, userEmail: email } }));
    if (result.ok) setCount(result.count);
  } catch {
    // The five-second poll will reconcile the count.
  }
}

export function useAdminUnreadChatCount(enabled: boolean) {
  const [value, setValue] = useState(count);
  useEffect(() => {
    const listener = () => setValue(count);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    setCount(0);
    void refreshAdminUnreadChatCount();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshAdminUnreadChatCount();
    }, POLL_MS);
    const onFocus = () => void refreshAdminUnreadChatCount();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [enabled]);
  return value;
}
