<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Referrals use central owner deposits, not cache, for cross-device validation.
- Signup country options come from libphonenumber-js and use country identifiers as values with English names and calling codes. Why: complete maintained coverage without collapsing countries that share a dialing prefix.
- Registration uses scoped compact styles and paired fields, with natural overflow for keyboards or enlarged text. Why: fit small screens without hiding controls or changing sign-in.
- CommunityAvatar uses public activity identities, never private account locations. Why: consistent portraits and flags without exposing KYC or registration data.
- Wallet balances and deposit/withdrawal requests live in platform_wallets/platform_payments and change only via the apply_balance_change/decide_payment DB functions (src/lib/balance.functions.ts); clients poll, never store balances locally. Why: one atomic, cross-device source of truth.
- Assigned rewards live in platform_rewards; reward collection atomically locks the owner record, credits through apply_balance_change, and marks it credited; admin-store mirrors authorized central records. Why: cross-device claims and administrator credits must never pay twice or affect another user.
- Chat uses central platform_chat_messages, validated platform sessions/guest capabilities, scoped polling and idempotent sends; only admins edit/delete. Shared ChatComposer/ChatText preserve paragraphs and safely render **bold**/==highlight== without HTML. Edits compare the original body. Why: private durable delivery, safe formatting and no stale overwrites.
- Chat read receipts persist per message and only the recipient marks displayed messages seen. Why: unread counts and ticks agree across devices.
- The user overview lives in DashboardOverview and reads the existing wallet, holdings, market, payment and trade stores without mutating financial data; dashboard.tsx owns navigation and wallet entry mode. Why: keep presentation changes separate from transaction logic.
- InvestMarketCard and admin product rows/previews share ProductPhoto with symbol-keyed defaults and admin photo precedence; panels retain order handlers. Why: consistent uncropped images and failure fallbacks without changing settlement.
- Investment sectors are presentation metadata on existing asset classes; agriculture uses commodity instruments and real estate uses quoted REIT ETFs. Why: reuse market pricing and order handling without inventing fixed-return products.
- PortfolioPanel keeps four summaries above shared market rows; InvestmentPlans supplies central plan rows with its existing handlers. Why: presentation must preserve live valuations, approval/closure logic and real history.
- AdvancedTradingTerminal renders live quote summaries and an external TradingView market chart; TradePanel delegates spot and forex actions to the existing panels in compact mode and retains futures/order handlers. Why: the advanced presentation reuses settlement logic and never invents chart history.
- TradePanel opens the shared AiBotPanel in a dialog seeded with the current advanced market; trading-views defines mode availability. Why: bot configuration stays accessible without replacing the user's selected market or duplicating the bot engine.
- Staking and mining use owner-scoped platform_investments via earn-investments and investment_action approval. Why: collections and closures never pay pending funds or duplicate credits.
- Investment activities are open-ended in database normalization and submission validation; asset purchases/conversions use request_asset_exchange/decide_asset_exchange, with cash or held units reserved until approval. Asset request classifiers keep sale/exchange actions distinct from running investment controls. Why: remove expiry without bypassing approval or duplicating asset delivery.

- Membership eligibility derives only from approved deposits in membership.ts; editable presentation content uses per-tier platform_settings keys through admin-validated membership-content.functions and shared polling. Why: synchronize plan copy without changing referral eligibility, balances or settlement terms.

- Holdings and completed trades mirror to platform_holdings/platform_trades via src/lib/holdings.functions.ts (syncHoldingsFn/listHoldingsFn/setHoldingPnlFn/recordTradeFn/listTradesFn); holdings-store reads approved central holdings on change signals and an interval; user cache imports are denied, admin-store pullServer merges server trades and holding P&L adjustments. Why: admin must see and adjust any user's holdings and trade history on any device without bypassing approved asset delivery.
- Investment product metadata is stored per immutable symbol in platform_settings through admin-validated products.functions; product-live checks revisions independently of quotes. Saved uploads use a stable catalog-authorized product-image route; only unsaved upload previews use signed URLs. Admin responses preserve storage references. Why: keep saved photos visible without expiry, refresh, or private-file exposure.
- Investments use investment_action row locks, unique collection IDs and approved-only collected totals; legacy closures adopt owner-matched central trades. Wallets reject cache imports and generic positive credits. Why: pending requests never pay and retries never credit twice.
- Continue creates a uniquely linked active investment via admin_continue_investment, debiting original capital atomically and using live entry pricing; preserve the closed predecessor. Why: prevent duplicate restarts and retain settled history.
- Live quote retrieval lives in quotes.server.ts behind the public quotes.functions wrapper and is shared by investment settlement. Why: avoid nested RPC calls and prevent provider/database helpers entering the client bundle.
- Legacy running positions mirror once into platform_trades; central records replace cached versions and exact administrator profit overrides market P&L. Authenticated live-finances long-polling emits opaque revision change signals to refetch authorized records, with periodic polling fallback. Why: keep user/admin visibility and profit consistent across open devices without exposing private financial data or relying on buffered streaming responses.
- Administrator trade deletion uses admin_delete_owner_trade with the selected owner email and reference plus central tombstones; clients match owner and reference without wallet payouts. Why: remove capital/profit only from the selected account and prevent stale devices recreating deleted trades.
- Portfolio investment tabs derive from investment-policy; legacy positions reconcile central owner-and-reference decisions, and administrator investment closure uses the existing request/approve settlement path. Why: reserved sales are not running investments, final states remove stale positions, and settlement remains approval-only.

- Product catalog deletion uses an administrator-validated, transaction-locked action and cleared tombstones; shared AdminProductsPage handles active/deleted views, while catalogHidden hides offerings but preserves quotes and existing financial records. Why: bulk clearing must not resurrect built-ins or change owner funds.

- New mining contract estimates and submissions use newContractMiningRate; saved rates remain unchanged. Why: calculators and submitted contracts must agree without a duration selector.
- LiveChatWidget owns the floating support chooser and retains the existing live-chat open event; its WhatsApp link shares the footer contact fallback. Why: offer both channels without changing conversation delivery or marking messages seen before chat opens.
- Payment-method availability and addresses are stored centrally under platform_settings key payment_methods (admin-store pull/push, 5s polling); WalletPanel hides all methods until the central record loads. Why: an admin-disabled method must never reappear on another device or from browser defaults.
- i18n: src/i18n (see src/i18n/AGENTS.md) translates rendered UI via local dictionaries. Why: whole-site coverage, no runtime API cost.
