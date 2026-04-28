import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const eventsOptions = () =>
  queryOptions({
    queryKey: ["events"] as const,
    queryFn: api.events,
  });
