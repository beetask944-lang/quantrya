import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { actOnInvestment, listInvestments, type InvestmentRecord } from '@/lib/investments.functions';
import { getCloudToken } from '@/lib/demo-auth';
import { availableInvestmentProfit, collectionPending, assetRequestKind, pendingInvestmentRequest, portfolioInvestmentState } from '@/lib/investment-policy';
import { Button } from '@/components/ui/button';
import { useLiveMarkets, pnl } from '@/lib/markets';
import { subscribeFinancialChanges, notifyFinancialChange } from '@/lib/financial-live';
import { DeleteTradeButton } from '@/components/DeleteTradeButton';
import { Play } from 'lucide-react';
import { InstrumentIcon } from '@/components/InstrumentIcon';
import { refreshBalance } from '@/lib/wallet-store';
import { withTimeout } from '@/lib/async';
import type { TradeOutcomeTiming } from '@/lib/admin-store';
import { patchCachedFinancialSnapshot } from '@/lib/user-financials';

type PortfolioPlanView = { tab: 'positions' | 'orders' | 'history'; query: string; hideValues: boolean; onCounts: (counts: { ongoing: number; pending: number; history: number }) => void };

export function InvestmentPlans({ admin = false, email, hideHeading = false, earnKind, portfolioView }: { admin?: boolean; email?: string; hideHeading?: boolean; earnKind?: 'staking'|'mining'; portfolioView?: PortfolioPlanView }) {
  const list = useServerFn(listInvestments);
  const act = useServerFn(actOnInvestment);
  const markets = useLiveMarkets();
  const [rows, setRows] = useState<InvestmentRecord[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const actionLock = useRef(false);
  const refreshSequence = useRef(0);
  const refresh = useCallback(async () => {
    const token = getCloudToken();
    if (!token) return;
    const sequence = ++refreshSequence.current;
    try { const result = await list({ data: { token } }); if (sequence === refreshSequence.current) setRows(result); } catch { /* retry on interval */ }
  }, [list]);
  useEffect(() => { void refresh(); const unsubscribe=subscribeFinancialChanges(()=>void refresh()); const id = setInterval(() => void refresh(), 4000); return () => {clearInterval(id);unsubscribe();}; }, [refresh]);
  const visibleRows = useMemo(() => rows.filter(row => row.status !== 'deleted' && (!email || row.email.toLowerCase().trim() === email.toLowerCase().trim()) && (!earnKind || row.data.earnKind === earnKind)), [rows, email, earnKind]);
  const onCounts = portfolioView?.onCounts;
  useEffect(() => {
    onCounts?.({ ongoing: visibleRows.filter(row => portfolioInvestmentState(row).tab === 'positions').length, pending: visibleRows.filter(row => portfolioInvestmentState(row).tab === 'orders').length, history: visibleRows.filter(row => portfolioInvestmentState(row).tab === 'history').length });
  }, [visibleRows, onCounts]);
  async function action(row: InvestmentRecord, action: 'approve'|'reject'|'collect'|'request-close'|'close'|'admin-close'|'approve-close'|'reject-close'|'approve-collect'|'reject-collect'|'adjust'|'set-outcome'|'continue', profit?: number, profitTiming?: TradeOutcomeTiming) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(row.id); setMessage('');
    try {
      const result = await withTimeout(act({ data: { token: getCloudToken() ?? '', id: row.id, action, profit, profitTiming } }));
      setRows(current => current.map(item => item.id !== row.id ? item : {
        ...item,
        ...(action === 'request-close' ? { close_status: 'pending' as const } : {}),
        ...(action === 'approve-close' && result.result === 'approved' ? { status: 'closed' as const, close_status: 'approved' as const } : {}),
        ...(action === 'reject-close' ? { close_status: 'rejected' as const } : {}),
        ...(action === 'approve' ? { status: 'active' as const } : {}),
        ...(action === 'reject' ? { status: 'rejected' as const } : {}),
        ...(action === 'approve-collect' ? { collect_status: 'approved' as const, pending_collect: 0 } : {}),
        ...(action === 'reject-collect' ? { collect_status: 'rejected' as const, pending_collect: 0 } : {}),
      }));
      if (action === 'collect' && result.result === 'submitted') {
        setRows(current => current.map(item => item.id === row.id ? { ...item, collect_status: 'pending', pending_collect: result.pendingAmount ?? 0 } : item));
      }
      setMessage(action === 'approve-close' && result.result === 'approved' ? 'Ended/Closed' : result.result === 'running' ? 'Running' : result.result === 'already-running' ? 'Already continued' : result.result === 'submitted' ? admin ? 'Submitted' : 'Pending' : result.result === 'approved' ? 'Approved' : result.result === 'rejected' ? 'Rejected' : 'Updated');
      if (result.result) {
        patchCachedFinancialSnapshot(row.email, snapshot => ({
          ...snapshot,
          balance: snapshot.balance + (action === 'admin-close' && result.result === 'approved' ? Number(result.credit ?? 0) : 0),
          investments: snapshot.investments.map(item => item.id !== row.id ? item : {
            ...item,
            ...(action === 'request-close' ? { close_status: 'pending' as const } : {}),
            ...(action === 'admin-close' && result.result === 'approved' ? { status: 'closed' as const, close_status: 'approved' as const } : {}),
            ...(action === 'collect' && result.result === 'submitted' ? {
              collect_status: 'pending' as const,
              pending_collect: Number(result.pendingAmount ?? 0),
            } : {}),
          }),
        }));
      }
      void refresh();
      void refreshBalance(row.email);
      notifyFinancialChange();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to update investment.'); }
    finally { actionLock.current = false; setBusy(null); }
  }
  if (portfolioView && !admin) {
    const money = (value: number) => portfolioView.hideValues ? '••••' : `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const price = (value: number, digits: number) => portfolioView.hideValues ? '••••' : value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const shown = visibleRows.filter(row => portfolioInvestmentState(row).tab === portfolioView.tab && `${row.data.name} ${row.data.sym}`.toLowerCase().includes(portfolioView.query.trim().toLowerCase()));
    return <>{message && <p role="status" className="py-3 text-sm text-primary">{message}</p>}{shown.map(row => {
      const current = markets.find(m => m.sym === row.data.sym)?.price;
      const profit = assetRequestKind(row) ? Number(row.data.finalProfit ?? 0) : row.status === 'pending' ? 0 : row.status === 'closed' ? Number(row.data.finalProfit ?? 0) : pnl({ ...row.data, openedAt: row.opened_at ?? '', maturesAt: row.ends_at ?? undefined }, current ?? row.data.entry) + Number(row.profit_adjustment);
      const available = availableInvestmentProfit(profit, Number(row.collected) + Number(row.pending_collect ?? 0));
      const requestKind = assetRequestKind(row);
      const active = row.status === 'active' && !requestKind;
      return <div key={row.id} className="portfolio-market-row" role="row">
        <div role="cell" className="portfolio-row-asset"><InstrumentIcon inst={{ sym: row.data.sym, name: row.data.name, cls: row.data.cls, price: current ?? row.data.entry, change: 0, digits: row.data.digits }} size={34} /><div><p className="font-semibold">{row.data.name || row.data.sym}</p><p className="text-xs text-muted-foreground">{requestKind ?? (row.data.earnKind ? row.data.earnKind === 'mining' ? 'Mining' : 'Staking' : row.data.cls === 'forex' ? 'Forex' : row.data.cls === 'crypto' ? 'Crypto' : row.data.cls === 'stocks' ? 'Stocks' : 'Commodities')}</p></div></div>
        <div role="cell" data-label="Status"><span className={`portfolio-status ${pendingInvestmentRequest(row) ? 'is-pending' : ''}`}>{portfolioInvestmentState(row).label}</span>{row.collect_status && <p className="mt-1 text-xs text-muted-foreground">Profit collection {row.collect_status}</p>}{row.close_status && row.status !== 'closed' && active && <p className="mt-1 text-xs text-muted-foreground">Closure {row.close_status}</p>}</div>
        <div role="cell" data-label="Invested" className="font-semibold tabular-nums">{money(row.data.amount)}</div>
        <div role="cell" data-label="Entry price" className="tabular-nums">{price(row.data.entry, row.data.digits)}</div>
        <div role="cell" data-label="Price now" className="tabular-nums">{price(current ?? row.data.entry, row.data.digits)}</div>
        <div role="cell" data-label="Profit" className={`font-semibold tabular-nums ${profit >= 0 ? 'text-success' : 'text-destructive'}`}>{row.status === 'pending' ? '—' : portfolioView.hideValues ? '••••' : `${profit >= 0 ? '+' : '−'}${money(Math.abs(profit))}`}{typeof row.data.pendingProfitOverride === 'number' && <p className="mt-1 text-xs font-normal text-muted-foreground">Scheduled at close: {row.data.pendingProfitOverride >= 0 ? '+' : '−'}{money(Math.abs(row.data.pendingProfitOverride))}</p>}{active && Number(row.collected) > 0 && <p className="mt-1 text-xs font-normal text-muted-foreground">Collected {money(Number(row.collected))}</p>}</div>
        <div role="cell" className="portfolio-row-actions">{active && <><Button className="invest-primary" size="sm" disabled={busy !== null || (!current && !row.data.earnKind) || available <= 0 || collectionPending(row) || row.close_status === 'pending'} onClick={() => action(row,'collect')}>{collectionPending(row) ? 'Pending' : 'Collect profit'}</Button><Button size="sm" variant="outline" disabled={busy !== null || row.close_status === 'pending'} onClick={() => action(row, 'request-close')}>{row.close_status === 'pending' ? 'Pending' : 'Close trade'}</Button></>}</div>
      </div>;
    })}</>;
  }
  return <section className={`${admin ? 'admin-investment-list ' : ''}space-y-4 border-t border-border pt-5`}>
    {!hideHeading && <h2 className="overview-heading text-xl">{admin ? 'Investment plans & closure requests' : 'Investment plans'}</h2>}
    {message && <p role="status" className="text-sm text-primary">{message}</p>}
    <div className="grid gap-4 lg:grid-cols-2">{rows.filter(row=>row.status !== 'deleted' && (!email||row.email===email) && (!earnKind || row.data.earnKind === earnKind)).map(row => {
      const current = markets.find(m => m.sym === row.data.sym)?.price;
      const profit = assetRequestKind(row) ? Number(row.data.finalProfit ?? 0) : row.status === 'pending' ? 0 : row.status === 'closed' ? Number(row.data.finalProfit ?? 0) : pnl({ ...row.data, openedAt: row.opened_at ?? '', maturesAt: row.ends_at ?? undefined }, current ?? row.data.entry) + Number(row.profit_adjustment);
      const available = availableInvestmentProfit(profit, Number(row.collected) + Number(row.pending_collect ?? 0));
      const requestKind = assetRequestKind(row);
      const active = row.status === 'active' && !requestKind;
      const savedOutcome = typeof row.data.pendingProfitOverride === 'number' ? row.data.pendingProfitOverride : profit;
      return <article key={row.id} className="rounded-lg border border-border bg-card p-4 space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"><div className="min-w-0"><h3 className="font-semibold [overflow-wrap:anywhere]">{row.data.name || row.data.sym}</h3>{admin && <p className="break-all text-xs text-muted-foreground">{row.email}</p>}</div><span className="shrink-0 text-xs capitalize text-primary">{row.status === 'pending' ? admin ? 'Submitted' : 'Pending' : row.status === 'rejected' ? 'Rejected' : row.status === 'closed' ? 'Ended/Closed' : 'Running'}</span></div>
        <div className="grid grid-cols-3 gap-2 text-xs"><div className="min-w-0">Capital<p className="font-semibold break-words">${row.data.amount.toFixed(2)}</p></div><div className="min-w-0">Available profit<p className="font-semibold break-words">${available.toFixed(2)}</p></div><div className="min-w-0">Collected<p className="font-semibold break-words">${Number(row.collected).toFixed(2)}</p></div></div>
        {typeof row.data.pendingProfitOverride === 'number' && <p className="text-xs font-medium text-muted-foreground">Scheduled at close: {row.data.pendingProfitOverride >= 0 ? '+' : '−'}${Math.abs(row.data.pendingProfitOverride).toFixed(2)}</p>}

        {row.status !== 'closed' && row.close_status && row.close_status !== 'pending' && <p className="text-sm capitalize">{row.close_status}</p>}
        {!admin && row.collect_status && row.collect_status !== 'pending' && <p className="text-sm">Profit collection {row.collect_status}</p>}
        {admin && row.close_status === 'pending' && <p className="text-sm text-primary">{assetRequestKind(row) === "Sale" ? "Sale requested" : "Closure requested"}</p>}
        <div className="flex flex-wrap gap-2">
          {admin ? <>
            <DeleteTradeButton id={row.id} email={row.email} symbol={row.data.sym} label="Delete investment" />
            {row.status === 'closed' && !requestKind && <Button size="sm" disabled={busy !== null || rows.some(next => Number(next.restarted_from) === row.id)} onClick={() => action(row,'continue')}><Play className="size-4" />{rows.some(next => Number(next.restarted_from) === row.id) ? 'Continued' : 'Continue'}</Button>}
            {row.status === 'pending' && <><Button size="sm" disabled={busy !== null} onClick={() => action(row,'approve')}>Approve {requestKind ?? "investment"}</Button><Button size="sm" variant="outline" disabled={busy !== null} onClick={() => action(row,'reject')}>Reject {requestKind ?? "investment"}</Button></>}
            {Number(row.pending_collect ?? 0) > 0 && <><Button size="sm" disabled={busy !== null} onClick={() => action(row,'approve-collect')}>Approve profit ${Number(row.pending_collect).toFixed(2)}</Button><Button size="sm" variant="outline" disabled={busy !== null} onClick={() => action(row,'reject-collect')}>Decline profit</Button></>}
            {row.status === 'active' && row.close_status === 'pending' && <><Button size="sm" disabled={busy !== null} onClick={() => action(row,'approve-close')}>Approve {requestKind ?? "closure"}</Button><Button size="sm" variant="outline" disabled={busy !== null} onClick={() => action(row,'reject-close')}>Decline {requestKind ?? "closure"}</Button></>}
            {active && row.close_status !== 'pending' && <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => action(row, 'admin-close')}>Close investment</Button>}
            {active && <form className="flex flex-wrap gap-2" onSubmit={event => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const rawAmount = String(form.get('profit') ?? '');
              const value = Number(rawAmount);
              if (!rawAmount.trim() || !Number.isFinite(value) || value <= 0) {
                setMessage('Enter a positive outcome amount.');
                return;
              }
              const timing = form.get('timing') === 'close' ? 'close' : 'now';
              const signedOutcome = form.get('outcome') === 'loss' ? -value : value;
              void action(row, 'set-outcome', signedOutcome, timing);
            }}>
              <select name="outcome" aria-label={`Outcome for ${row.data.sym}`} defaultValue={savedOutcome < 0 ? 'loss' : 'profit'} className="rounded-md border border-input bg-background px-2 py-1 text-sm">
                <option value="profit">Profit</option>
                <option value="loss">Loss</option>
              </select>
              <input name="profit" aria-label={`Profit or loss amount for ${row.data.sym}`} type="number" min="0.01" step="0.01" defaultValue={Math.abs(savedOutcome).toFixed(2)} className="w-28 rounded-md border border-input bg-background px-2 text-sm"/>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Apply outcome timing
                <select name="timing" aria-label={`Apply timing for ${row.data.sym}`} defaultValue={typeof row.data.pendingProfitOverride === 'number' ? 'close' : 'now'} className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground">
                  <option value="now">Immediately</option>
                  <option value="close">When the trade closes</option>
                </select>
              </label>
              <Button size="sm" variant="outline" disabled={busy !== null}>Set outcome</Button>
            </form>}
          </> : active && <><Button size="sm" disabled={busy !== null || (!current && !row.data.earnKind) || available <= 0 || collectionPending(row) || row.close_status === 'pending'} onClick={() => action(row,'collect')}>{collectionPending(row) ? 'Pending' : 'Collect profit'}</Button><Button size="sm" variant="outline" disabled={busy !== null || row.close_status === 'pending'} onClick={() => action(row, 'request-close')}>{row.close_status === 'pending' ? 'Pending' : 'Close investment'}</Button></>}
        </div>
      </article>;
    })}</div>
  </section>;
}

/** Admin list of pending profit collections awaiting approval. */
export function ProfitCollectRequests() {
  const list = useServerFn(listInvestments);
  const act = useServerFn(actOnInvestment);
  const [rows, setRows] = useState<InvestmentRecord[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const actionLock = useRef(false);
  const refresh = useCallback(async () => {
    const token = getCloudToken();
    if (!token) return;
    try { setRows(await list({ data: { token } })); } catch { /* retry */ }
  }, [list]);
  useEffect(() => { void refresh(); const off = subscribeFinancialChanges(() => void refresh()); const id = setInterval(() => void refresh(), 4000); return () => { clearInterval(id); off(); }; }, [refresh]);
  async function decide(row: InvestmentRecord, action: 'approve-collect' | 'reject-collect' | 'approve-close' | 'reject-close') {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(row.id); setMessage('');
    try {
      const r = await withTimeout(act({ data: { token: getCloudToken() ?? '', id: row.id, action } }));
      setRows(current => current.map(item => item.id !== row.id ? item : {
        ...item,
        ...(action === 'approve-close' ? { status: 'closed' as const, close_status: 'approved' as const } : {}),
        ...(action === 'reject-close' ? { close_status: 'rejected' as const } : {}),
        ...(action === 'approve-collect' ? { collect_status: 'approved' as const, pending_collect: 0 } : {}),
        ...(action === 'reject-collect' ? { collect_status: 'rejected' as const, pending_collect: 0 } : {}),
      }));
      setMessage(r.result === 'approved' ? action === 'approve-close' ? 'Ended/Closed' : 'Approved' : 'Rejected');
      void refresh(); notifyFinancialChange();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Unable to update.'); }
    finally { actionLock.current = false; setBusy(null); }
  }
  const pending = rows.filter(r => r.status !== 'deleted' && Number(r.pending_collect ?? 0) > 0);
  const closures = rows.filter(r => r.status === 'active' && r.close_status === 'pending');
  return <><section className="mt-6 space-y-3">
    <div><h2 className="text-lg font-semibold">Profit collections <span className="text-sm text-muted-foreground">({pending.length})</span></h2><p className="text-sm text-muted-foreground">Approve or reject profit that users have collected from their investments.</p></div>
    {message && <p role="status" className="text-sm text-primary">{message}</p>}
    <div className="admin-table-wrap rounded-xl border border-border bg-card">
      <table className="admin-table w-full text-sm">
        <thead className="bg-muted/40 text-xs uppercase text-muted-foreground"><tr><th className="p-3 text-left">User</th><th className="p-3 text-left">Investment</th><th className="p-3 text-left">Capital</th><th className="p-3 text-left">Profit requested</th><th className="p-3 text-left">Status</th><th className="p-3 text-right">Actions</th></tr></thead>
        <tbody>
          {pending.map(row => <tr key={row.id} className="border-t border-border">
            <td data-label="User" className="p-3 break-all">{row.email}</td>
            <td data-label="Investment" className="p-3">{row.data.name || row.data.sym}</td>
            <td data-label="Capital" className="p-3 tabular-nums">${Number(row.data.amount).toFixed(2)}</td>
            <td data-label="Profit requested" className="p-3 font-semibold tabular-nums">${Number(row.pending_collect).toFixed(2)}</td>
            <td data-label="Status" className="p-3 text-primary">Pending</td>
            <td data-label="Actions" className="p-3"><div className="flex justify-end gap-2"><Button size="sm" disabled={busy !== null} onClick={() => decide(row, 'approve-collect')}>Approve</Button><Button size="sm" variant="outline" disabled={busy !== null} onClick={() => decide(row, 'reject-collect')}>Reject</Button></div></td>
          </tr>)}
          {pending.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No pending profit collections.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>
  <section className="mt-6 space-y-3">
    <div><h2 className="text-lg font-semibold">Trade closures & asset sales <span className="text-sm text-muted-foreground">({closures.length})</span></h2><p className="text-sm text-muted-foreground">Investment closure approval pays capital plus eligible profit; rejected investments keep running. Sale rejection returns the reserved asset.</p></div>
    <div className="admin-table-wrap rounded-xl border border-border bg-card">
      <table className="admin-table w-full text-sm">
        <thead className="bg-muted/40 text-xs uppercase text-muted-foreground"><tr><th className="p-3 text-left">User</th><th className="p-3 text-left">Investment</th><th className="p-3 text-left">Capital</th><th className="p-3 text-left">Collected</th><th className="p-3 text-left">Status</th><th className="p-3 text-right">Actions</th></tr></thead>
        <tbody>
          {closures.map(row => <tr key={row.id} className="border-t border-border">
            <td data-label="User" className="p-3 break-all">{row.email}</td>
            <td data-label="Investment" className="p-3">{row.data.name || row.data.sym}</td>
            <td data-label="Capital" className="p-3 tabular-nums">${Number(row.data.amount).toFixed(2)}</td>
            <td data-label="Collected" className="p-3 tabular-nums">${Number(row.collected).toFixed(2)}</td>
            <td data-label="Status" className="p-3 text-primary">Pending</td>
            <td data-label="Actions" className="p-3"><div className="flex justify-end gap-2"><Button size="sm" disabled={busy !== null} onClick={() => decide(row, 'approve-close')}>Approve</Button><Button size="sm" variant="outline" disabled={busy !== null} onClick={() => decide(row, 'reject-close')}>Reject</Button></div></td>
          </tr>)}
          {closures.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No pending trade closures.</td></tr>}
        </tbody>
      </table>
    </div>
  </section></>;
}
