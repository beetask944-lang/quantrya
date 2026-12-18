import "flag-icons/css/flag-icons.min.css";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { communityIdentity, type PublicCommunityIdentity } from "@/lib/community-identity";

const portraits = import.meta.glob<string>("../assets/community/trader-*.jpg", { eager: true, import: "default" });

export function CommunityAvatar({ activity }: { activity: PublicCommunityIdentity & { trader: string; pinned?: boolean } }) {
  const identity = communityIdentity(activity);
  const uploadedAvatar = identity.avatar?.startsWith("data:image/") ? identity.avatar : undefined;
  const src = uploadedAvatar ?? (identity.portraitIndex === undefined ? undefined : portraits[`../assets/community/trader-${identity.portraitIndex}.jpg`]);
  const initials = activity.trader.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("");
  const fallback = <span aria-label={activity.trader}>{initials}</span>;
  return (
    <span className="relative block size-10 shrink-0">
      <span className="grid size-10 place-items-center overflow-hidden rounded-full border border-border bg-primary/10 text-sm font-bold text-primary">
        {src ? <ImageWithFallback src={src} alt={activity.trader} width={40} height={40} loading="lazy" className="size-full object-cover" fallback={fallback} /> : fallback}
      </span>
      {identity.country && <span role="img" aria-label={`${identity.country.name} flag`} title={identity.country.name} className="absolute -bottom-0.5 -right-1 grid size-5 place-items-center overflow-hidden rounded-full border-2 border-card bg-card">
        <span aria-hidden="true" className={`fi fi-${identity.country.code.toLowerCase()} fis block size-full rounded-full`} />
      </span>}
    </span>
  );
}