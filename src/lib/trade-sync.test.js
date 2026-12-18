import { expect, test } from "bun:test";
import { mergeCentralTrades, planCentralTradePatch, positionWithTradeProfit, reconcileTradePositions, centralCustomerTrade } from "./trade-sync";
import { pnl } from "./markets";
test("central profit replaces an existing stale trade",()=>{
  expect(mergeCentralTrades([{id:1,pnl:0}],[{id:1,pnl:75}])).toEqual([{id:1,pnl:75}]);
});
test("trade references from different owners never replace each other",()=>{
  const alice={id:7,email:"alice@example.com",pnl:20,status:"open"};
  const bob={id:7,email:"bob@example.com",pnl:50,status:"open"};
  expect(mergeCentralTrades([alice],[bob])).toEqual([bob,alice]);
  const position={id:7,ownerEmail:"alice@example.com",amount:100,entry:100,side:"BUY"};
  expect(positionWithTradeProfit(position,{...bob,profitOverride:999})).toEqual(position);
});
test("central deletion removes a cached trade rather than restoring it",()=>{
  expect(mergeCentralTrades([{id:1,status:"open",pnl:40}], [{id:1,status:"deleted",pnl:40}])).toEqual([]);
});
test("exact administrator profit is shown despite market movement",()=>{
  const p={id:1,amount:50,entry:4034.8,side:"BUY"};
  const synced=positionWithTradeProfit(p,{profitOverride:25});
  expect(pnl(synced,2385.6)).toBe(25);
  expect(pnl(positionWithTradeProfit(synced,{profitOverride:0}),2385.6)).toBe(0);
});
test("an admin trade patch only touches the target user's rows, even when trade ids collide",()=>{
  const rows=[
    {id:11,email:"alice@example.com",data:{id:7,status:"open",pnl:0}},
    {id:22,email:"bob@example.com",data:{id:7,status:"open",pnl:0}},
  ];
  const planned=planCentralTradePatch(rows,"alice@example.com",{pnl:150,profitOverride:150});
  expect(planned).toHaveLength(1);
  expect(planned[0].id).toBe(11);
  expect(planned[0].data.pnl).toBe(150);
  expect(rows[1].data.pnl).toBe(0);
});
test("an admin trade patch matches the owner email case-insensitively and skips deleted rows",()=>{
  const rows=[
    {id:11,email:"Alice@Example.com",data:{id:7,status:"open"}},
    {id:12,email:"alice@example.com",data:{id:7,status:"deleted"}},
  ];
  const planned=planCentralTradePatch(rows,"alice@example.com",{status:"closed",pnl:-20});
  expect(planned).toHaveLength(1);
  expect(planned[0].id).toBe(11);
  expect(planned[0].data.status).toBe("closed");
});
test("an admin trade patch for a different user changes nothing",()=>{
  const rows=[{id:11,email:"alice@example.com",data:{id:7,status:"open",pnl:5}}];
  expect(planCentralTradePatch(rows,"carol@example.com",{pnl:999})).toEqual([]);
  expect(rows[0].data.pnl).toBe(5);
});
test("approval replaces a cached pending trade with active for the same owner", () => {
  const position = { id: 7, tradeId: 7, ownerEmail: "alice@example.com", status: "pending" };
  expect(reconcileTradePositions([position], [{ id: 7, email: "alice@example.com", status: "open" }], "alice@example.com")[0].status).toBe("active");
});
test("closed, cancelled and deleted trades remove even previously active positions", () => {
  for (const status of ["closed", "cancelled", "deleted"]) expect(reconcileTradePositions([{ id: 7, ownerEmail: "alice@example.com", status: "active" }], [{ id: 7, email: "alice@example.com", status }], "alice@example.com")).toEqual([]);
});
test("administrator decisions never change another owner's matching trade reference", () => {
  const position = { id: 7, ownerEmail: "alice@example.com", status: "pending" };
  expect(reconcileTradePositions([position], [{ id: 7, email: "bob@example.com", status: "closed" }], "alice@example.com")).toEqual([position]);
  expect(reconcileTradePositions([position], [], "bob@example.com")).toEqual([]);
});
test("central customer requests remain visible without a local account cache", () => {
  expect(centralCustomerTrade({ email: "alice@example.com", investmentId: 7 })).toBe(true);
  expect(centralCustomerTrade({ email: "alice@example.com", serverId: 9 })).toBe(true);
  expect(centralCustomerTrade({ email: "user@demo.com", serverId: 9 })).toBe(false);
  expect(centralCustomerTrade({ email: "admin@quantyra.com", investmentId: 7 })).toBe(false);
  expect(centralCustomerTrade({})).toBe(false);
});