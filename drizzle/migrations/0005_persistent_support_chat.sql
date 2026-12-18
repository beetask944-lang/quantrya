CREATE TABLE public.platform_chat_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 conversation_id text NOT NULL,
 client_key text NOT NULL,
 customer_name text NOT NULL DEFAULT '',
 customer_email text NOT NULL DEFAULT '',
 sender text NOT NULL CHECK (sender IN ('user','agent')),
 body text NOT NULL DEFAULT '',
 attachment jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 deleted_at timestamptz,
 deleted_by text,
 UNIQUE (conversation_id, client_key)
);
GRANT ALL ON public.platform_chat_messages TO service_role;
ALTER TABLE public.platform_chat_messages ENABLE ROW LEVEL SECURITY;
CREATE INDEX platform_chat_messages_conversation_time ON public.platform_chat_messages (conversation_id, created_at);
COMMENT ON TABLE public.platform_chat_messages IS 'Durable private support messages accessed only through server-validated platform sessions or unguessable guest capabilities. No expiry or automatic deletion. Administrator manual deletion creates a tombstone.';