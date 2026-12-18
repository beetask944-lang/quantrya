CREATE TABLE public.platform_holdings (
  email text not null,
  sym text not null,
  name text not null default '',
  units numeric not null default 0,
  cost_usd numeric not null default 0,
  pnl_adjustment numeric not null default 0,
  updated_at timestamptz not null default now(),
  PRIMARY KEY (email, sym)
);
GRANT ALL ON public.platform_holdings TO service_role;
ALTER TABLE public.platform_holdings ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.platform_trades (
  id bigint generated always as identity primary key,
  email text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
GRANT ALL ON public.platform_trades TO service_role;
ALTER TABLE public.platform_trades ENABLE ROW LEVEL SECURITY;