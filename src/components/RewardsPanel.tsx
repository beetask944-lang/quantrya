import { useMemo, useRef, useState } from "react";
import { Gift, CheckCircle2, Clock } from "lucide-react";
import { adminActions, useAdminStore } from "@/lib/admin-store";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function RewardsPanel({ email }: { email: string }) {
  const store = useAdminStore();
  const collecting = useRef(false);
  const [collectingId, setCollectingId] = useState<number | null>(null);
  const collect = async (id: number) => {
    if (collecting.current) return;
    collecting.current = true;
    setCollectingId(id);
    try {
      const result = await adminActions.creditReward(id);
      toast.success(result?.alreadyCollected ? "Already collected" : "Reward collected — added to wallet", { duration: 2500 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not collect reward. Please retry.");
    } finally {
      collecting.current = false;
      setCollectingId(null);
    }
  };
  const rewards = useMemo(
    () => store.rewards.filter(r => r.email.toLowerCase() === email.toLowerCase()),
    [store.rewards, email],
  );

  const total = rewards.reduce((s, r) => s + r.amount, 0);
  const credited = rewards.filter(r => r.status === "credited").reduce((s, r) => s + r.amount, 0);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-bold text-lg">Rewards</h2>
        <p className="text-sm text-muted-foreground">Bonuses and rewards assigned to your account.</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-card border border-border p-4">
          <div className="text-xs text-muted-foreground">Total rewards</div>
          <div className="text-xl font-bold mt-1">${total.toFixed(2)}</div>
        </div>
        <div className="rounded-2xl bg-card border border-border p-4">
          <div className="text-xs text-muted-foreground">Credited</div>
          <div className="text-xl font-bold mt-1 text-primary">${credited.toFixed(2)}</div>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border divide-y divide-border overflow-hidden">
        {rewards.length === 0 && (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No rewards yet. Keep trading — rewards appear here once assigned.
          </div>
        )}
        {rewards.map(r => (
          <div key={r.id} className="p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="size-10 shrink-0 grid place-items-center rounded-xl bg-primary/10 text-primary">
                  <Gift className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold break-words">{r.title}</div>
                  <div className="text-xs text-muted-foreground break-words capitalize">
                    {r.type} · {r.createdAt}{r.note ? ` · ${r.note}` : ""}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-bold">${r.amount.toFixed(2)}</div>
                <div className={`text-[11px] inline-flex items-center gap-1 ${r.status === "credited" ? "text-primary" : "text-muted-foreground"}`}>
                  {r.status === "credited" ? <CheckCircle2 className="size-3" /> : <Clock className="size-3" />}
                  {r.status === "credited" ? "Credited" : "Pending"}
                </div>
              </div>
            </div>
            {r.status === "assigned" && (
              <div className="mt-3 flex justify-end">
                <Button className="min-h-11 w-full sm:w-auto" disabled={collectingId !== null} onClick={() => void collect(r.id)}>
                  <Gift className="size-4" /> {collectingId === r.id ? "Collecting…" : "Collect reward"}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export default RewardsPanel;
