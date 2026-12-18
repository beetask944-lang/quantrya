import { useCallback, useEffect, useRef, useState } from "react";
import { actOnInvestment, listInvestments, type InvestmentRecord } from "./investments.functions";
import { getCloudToken, getSession } from "./demo-auth";
import { notifyFinancialChange, subscribeFinancialChanges } from "./financial-live";
import { refreshBalance } from "./wallet-store";
import { collectionPending } from "./investment-policy";
import type { Miner, Stake } from "./markets";

export function useEarnInvestments() {
  const [rows,setRows] = useState<InvestmentRecord[]>([]);
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const refreshSequence = useRef(0);
  const refresh = useCallback(async () => {
    const token = getCloudToken();
    const email = getSession()?.email;
    if (!token || !email) return;
    const sequence=++refreshSequence.current;
    const result = await listInvestments({data:{token}});
    if (sequence===refreshSequence.current) setRows(result.filter(row => row.email === email));
  },[]);
  useEffect(() => {
    void refresh().catch(()=>{});
    const off = subscribeFinancialChanges(()=>void refresh().catch(()=>{}));
    const interval = setInterval(()=>void refresh().catch(()=>{}),4000);
    return ()=>{off();clearInterval(interval);};
  },[refresh]);
  async function run(id:number,action:"submit"|"collect"|"close",earn?:{kind:"staking"|"mining"|"mining-plan";planId:string;durationId?:string;amount?:number;units?:number}) {
    if (lock.current) return false;
    const row = rows.find(r=>r.id===id);
    if (action === "collect" && row && (collectionPending(row) || row.close_status === "pending")) return false;
    lock.current=true;setBusy(true);
    try {
      const result=await actOnInvestment({data:{token:getCloudToken()??"",id,action,earn}});
      if (action === "collect") setRows(current=>current.map(r=>r.id===id?{...r,collect_status:"pending",pending_collect:result.pendingAmount??0}:r));
      if (action === "close") setRows(current=>current.map(r=>r.id===id?{...r,close_status:"pending"}:r));
      await refresh();
      await refreshBalance(getSession()?.email??"");notifyFinancialChange();
      return true;
    } finally { lock.current=false;setBusy(false); }
  }
  const active=rows.filter(row=>row.status==="active");
  const decorate=(row:InvestmentRecord)=>({...row.data.earnData,id:row.id,ownerEmail:row.email,startedAt:row.opened_at??"",profitAdjustment:Number(row.profit_adjustment),collected:Number(row.collected)+Number(row.pending_collect??0),pendingCollect:collectionPending(row),closePending:row.close_status==="pending"});
  return { busy, run, stakes:active.filter(r=>r.data.earnKind==="staking").map(decorate) as Stake[], miners:active.filter(r=>r.data.earnKind==="mining").map(decorate) as Miner[] };
}