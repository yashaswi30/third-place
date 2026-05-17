import type { PlannerPayload } from "../types/aiPlanner";

const PLANNER_PAYLOAD_KEY = "third-place-ai-planner-payload";

export function savePlannerPayload(payload: PlannerPayload) {
  localStorage.setItem(PLANNER_PAYLOAD_KEY, JSON.stringify(payload));
}

export function getSavedPlannerPayload(): PlannerPayload | null {
  try {
    const saved = localStorage.getItem(PLANNER_PAYLOAD_KEY);

    if (!saved) {
      return null;
    }

    return JSON.parse(saved) as PlannerPayload;
  } catch {
    return null;
  }
}

export function clearSavedPlannerPayload() {
  localStorage.removeItem(PLANNER_PAYLOAD_KEY);
}