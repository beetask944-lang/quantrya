CREATE TABLE public.platform_accounts (
  email text PRIMARY KEY,
  username text NOT NULL UNIQUE,
  phone text,
  role text NOT NULL DEFAULT 'user',
  status text NOT NULL DEFAULT 'active',
  password_hash text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.platform_sessions (
  token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL REFERENCES public.platform_accounts(email) ON DELETE CASCADE,
  role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX platform_sessions_email_idx ON public.platform_sessions(email);

GRANT ALL ON public.platform_accounts TO service_role;
GRANT ALL ON public.platform_sessions TO service_role;

ALTER TABLE public.platform_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_sessions ENABLE ROW LEVEL SECURITY;