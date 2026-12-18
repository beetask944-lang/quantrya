import { useState } from "react";
import { Trash2 } from "lucide-react";
import { adminActions } from "@/lib/admin-store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

export function DeleteTradeButton({ id, email, symbol, label }: { id: number; email: string; symbol: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    if (await adminActions.deleteTrade(id, email)) setOpen(false);
    setBusy(false);
  }
  return <>
    <Button size={label ? "sm" : "icon"} variant={label ? "outline" : "ghost"} className="text-destructive" title={`Delete ${symbol} trade`} aria-label={`Delete ${symbol} trade`} onClick={() => setOpen(true)}><Trash2 className="size-4" />{label}</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Delete {symbol} trade?</DialogTitle><DialogDescription>This removes the trade and its invested amount and profit from the user’s portfolio. No funds are refunded. This cannot be undone.</DialogDescription></DialogHeader>
        <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Keep trade</Button><Button variant="destructive" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete trade"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}