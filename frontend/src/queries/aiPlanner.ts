import type {
  ItineraryAnchor,
  ItineraryResponse,
  PlannerAnswers,
  RecommendationResponse,
} from "../types/aiPlanner";

export async function getAiPlannerRecommendations(payload: {
  answers: PlannerAnswers;
  top_n?: number;
}) {
  const response = await fetch("/api/ai-planner/recommendations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Failed to load recommendations: ${response.status}`);
  }

  return response.json() as Promise<RecommendationResponse>;
}

export async function getAiPlannerItinerary(payload: {
  anchor: ItineraryAnchor;
  answers: PlannerAnswers;
}) {
  const response = await fetch("/api/ai-planner/itinerary", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Failed to load itinerary: ${response.status}`);
  }

  return response.json() as Promise<ItineraryResponse>;
}