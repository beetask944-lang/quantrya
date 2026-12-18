import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getDashboardMessageFn } from "./holdings.functions";
import { getCloudToken } from "./demo-auth";

/** Administrator ticker message for a user; polled so changes appear within seconds. */
export function useDashboardMessage(email?: string) {
  const fetchMsg = useServerFn(getDashboardMessageFn);
  const [message, setMessage] = useState("");
  const refresh = useCallback(async () => {
    const token = getCloudToken();
    if (!token) return;
    try { const r = await fetchMsg({ data: { token, email } }); if (r.ok) setMessage(r.message); } catch { /* keep last */ }
  }, [fetchMsg, email]);
  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 3000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(id); window.removeEventListener("focus", onFocus); };
  }, [refresh]);
  return { message, refresh };
}
