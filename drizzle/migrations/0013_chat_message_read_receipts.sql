ALTER TABLE public.platform_chat_messages ADD COLUMN seen_at timestamptz;
CREATE INDEX platform_chat_unseen_idx ON public.platform_chat_messages (conversation_id, sender) WHERE seen_at IS NULL AND deleted_at IS NULL;
COMMENT ON COLUMN public.platform_chat_messages.seen_at IS 'Recipient read timestamp; set only through validated conversation access.';