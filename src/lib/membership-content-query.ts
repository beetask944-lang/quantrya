import { queryOptions, useQuery } from "@tanstack/react-query";
import { listMembershipContent } from "./membership-content.functions";
import { applyMembershipContent } from "./membership-content";

export const membershipContentQuery = queryOptions({
  queryKey: ["membership-content"],
  queryFn: () => listMembershipContent(),
  refetchInterval: 5000,
  refetchOnWindowFocus: true,
});

export function useMembershipLevels() {
  const { data } = useQuery(membershipContentQuery);
  return applyMembershipContent(data ?? []);
}