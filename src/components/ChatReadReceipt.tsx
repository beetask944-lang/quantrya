import { Check, CheckCheck } from "lucide-react";

export function ChatReadReceipt({ seenAt }: { seenAt?: string | null }) {
  const Icon = seenAt ? CheckCheck : Check;
  return <span className="mt-1 flex justify-end opacity-80" role="img" aria-label={seenAt ? "Seen" : "Not seen"} title={seenAt ? "Seen" : "Not seen"}>
    <Icon className="size-4 shrink-0" />
  </span>;
}