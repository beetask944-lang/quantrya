import { Download, FileText } from "lucide-react";
import type { ChatAttachment } from "@/lib/chat-store";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { localImageSource } from "@/lib/local-image-source";

/** Renders a chat attachment (image preview or file chip) with a download action. */
export function ChatAttachmentView({ attachment, tone = "light" }: { attachment: ChatAttachment; tone?: "light" | "dark" }) {
  const isImage = attachment.type.startsWith("image/");
  const subtle = tone === "dark" ? "text-white/80 hover:text-white" : "text-muted-foreground hover:text-foreground";

  return (
    <div className="space-y-1">
      {isImage ? (
        <a href={attachment.url} target="_blank" rel="noreferrer" className="block">
          <ImageWithFallback
            src={localImageSource(attachment.url)}
            alt={attachment.name || "Chat attachment"}
            className="max-h-48 w-full max-w-[220px] rounded-lg object-cover border border-black/10"
            fallback={<span className="grid min-h-24 w-full max-w-[220px] place-items-center rounded-lg border border-black/10 bg-muted text-xs text-muted-foreground">Preview unavailable</span>}
          />
        </a>
      ) : (
        <a
          href={attachment.url}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium border border-black/10 ${subtle}`}
        >
          <FileText className="size-4" /> {attachment.name || "Attachment"}
        </a>
      )}
      <a
        href={attachment.url}
        download={attachment.name || "attachment"}
        className={`inline-flex items-center gap-1 text-[11px] font-medium ${subtle}`}
      >
        <Download className="size-3" /> Download
      </a>
    </div>
  );
}
