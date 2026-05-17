import type { PlannerPayload } from "../types/aiPlanner";

const PLANNER_PAYLOAD_KEY = "third-place-ai-planner-payload";
const PLANNER_DRAFT_KEY = "third-place-ai-planner-answers";

export function savePlannerPayload(payload: PlannerPayload) {
  sessionStorage.setItem(PLANNER_PAYLOAD_KEY, JSON.stringify(payload));
}

export function getSavedPlannerPayload(): PlannerPayload | null {
  try {
    const saved = sessionStorage.getItem(PLANNER_PAYLOAD_KEY);

    if (!saved) {
      return null;
    }

    return JSON.parse(saved) as PlannerPayload;
  } catch {
    return null;
  }
}

export function clearSavedPlannerPayload() {
  sessionStorage.removeItem(PLANNER_PAYLOAD_KEY);
}

export function clearSavedPlannerDraft() {
  sessionStorage.removeItem(PLANNER_DRAFT_KEY);
}

export function clearAllPlannerSession() {
  sessionStorage.removeItem(PLANNER_PAYLOAD_KEY);
  sessionStorage.removeItem(PLANNER_DRAFT_KEY);
}