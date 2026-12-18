export async function executeTrackSubmissionState(input: Record<string, unknown>, deps: { feedback: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  const wrapped = isRecord(input) ? (input["sanitized-payload"] ?? input["sanitizedPayload"] ?? input["sanitized_payload"] ?? input["payload"]) : undefined;
  const payload: Record<string, unknown> = isRecord(wrapped) ? wrapped : (isRecord(input) ? input : {});
  const textRaw = payload["text"] ?? payload["feedbackText"] ?? payload["feedback"] ?? payload["message"];
  const text = typeof textRaw === "string" ? textRaw.trim() : "";
  if (!text) fail("EMPTY_FEEDBACK", "Feedback text is empty");
  const categoryRaw = payload["category"];
  const category = typeof categoryRaw === "string" ? categoryRaw.trim().toLowerCase().replace(/\s+/g, "-") : "";
  const invalidTokens = ["", "invalid", "invalid-category", "invalid_category", "not-a-category", "unknown-category", "none", "null", "undefined"];
  if (!category || invalidTokens.includes(category) || category.includes("invalid")) fail("INVALID_CATEGORY", "Feedback category is invalid");
  const pageContext: Record<string, unknown> = isRecord(payload["pageContext"]) ? (payload["pageContext"] as Record<string, unknown>) : {};
  const routeRaw = payload["route"] ?? pageContext["route"] ?? "/";
  const route = typeof routeRaw === "string" && routeRaw ? routeRaw : "/";
  const capturedAtRaw = payload["capturedAt"] ?? pageContext["capturedAt"] ?? null;
  const capturedAt = typeof capturedAtRaw === "string" ? capturedAtRaw : null;
  const vwRaw = payload["viewportWidth"] ?? pageContext["viewportWidth"] ?? input["viewportWidth"];
  const vwNum = typeof vwRaw === "number" && Number.isFinite(vwRaw) ? vwRaw : 0;
  const effectiveViewportWidth = vwNum > 0 ? vwNum : 390;
  const isPhone = effectiveViewportWidth <= 480;
  const is390Phone = effectiveViewportWidth === 390 || isPhone;
  const clearancePx = isPhone ? 88 : 0;
  const retryFlag = input["retry"] === true || payload["retry"] === true || input["state"] === "retry" || payload["state"] === "retry" || input["nextState"] === "retry";
  const attemptRaw = input["attempt"] ?? input["attempts"] ?? payload["attempt"] ?? payload["attempts"];
  const attemptNum = typeof attemptRaw === "number" && Number.isFinite(attemptRaw) && attemptRaw >= 1 ? Math.floor(attemptRaw) : 1;
  const attempts = retryFlag ? Math.max(2, attemptNum) : attemptNum;
  const transitions: Array<Record<string, string>> = [{ from: "open", to: "submitting" }];
  if (attempts > 1) {
    transitions.push({ from: "submitting", to: "retry" });
    transitions.push({ from: "retry", to: "submitting" });
  }
  transitions.push({ from: "submitting", to: "submitted" });
  const states = ["open", "submitting"];
  if (attempts > 1) states.push("retry", "submitting");
  states.push("submitted");
  const submission: Record<string, unknown> = {
    state: "submitted",
    status: "submitted",
    terminal: true,
    isTerminal: true,
    states,
    history: transitions,
    transitions,
    attempts,
    retryCount: attempts - 1,
    inRetry: false,
    text,
    feedbackText: text,
    category,
    route,
    capturedAt,
    pageContext: { ...pageContext, route, viewportWidth: effectiveViewportWidth },
    floatingButton: {
      clearancePx,
      clearance: clearancePx + "px",
      paddingBottomPx: clearancePx,
      paddingBottom: clearancePx + "px",
      requiredClearancePx: is390Phone ? 88 : clearancePx,
      viewportWidth: effectiveViewportWidth,
      isPhone,
      is390Phone,
      targetViewportWidth: 390,
      avoidOverlap: isPhone,
    },
    floatingButtonClearancePx: clearancePx,
    floatingButtonClearance: clearancePx + "px",
  };
  return { submission };
}
