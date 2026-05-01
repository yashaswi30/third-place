import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const publicEventsOptions = () =>
  queryOptions({
    queryKey: ["public-events"] as const,
    queryFn: api.publicEvents,
  });

export const communityEventsOptions = () =>
  queryOptions({
    queryKey: ["community-events"] as const,
    queryFn: api.communityEvents,
  });
