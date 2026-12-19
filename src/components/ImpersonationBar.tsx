import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Eye, LogOut } from "lucide-react";
import { getImpersonation, stopImpersonation } from "@/lib/demo-auth";

/**
 * Discreet floating pill shown only to an admin who is viewing a user's panel.
 * It is rendered from the admin's own browser state, so the account owner never
 * sees it in their session.
 */
export function ImpersonationBar() {
  const navigate = useNavigate();
  const [active, setActive] = useState<{ adminName: string; userEmail: string } | null>(null);

  useEffect(() => {
    const rec = getImpersonation();
    if (rec) setActive({ adminName: rec.admin.name, userEmail: rec.userEmail });
  }, []);

  if (!active) return null;

  function exit() {
    stopImpersonation();
    setActive(null);
    navigate({ to: "/admin/users", replace: true });
  }

  return (
    <div className="fixed bottom-24 md:bottom-4 left-1/2 -translate-x-1/2 z-[60] px-2 w-full max-w-md">
      <div className="flex items-center gap-2 rounded-full bg-foreground text-background shadow-lg px-3 py-2 text-xs">
        <Eye className="size-4 shrink-0" />
        <span className="min-w-0 truncate">
          Viewing <span className="font-semibold">{active.userEmail}</span>
        </span>
        <button
          onClick={exit}
          className="ml-auto inline-flex items-center gap-1 rounded-full bg-background text-foreground px-3 py-1 font-semibold shrink-0"
        >
          <LogOut className="size-3.5" /> Back to control panel
        </button>
      </div>
    </div>
  );
}
