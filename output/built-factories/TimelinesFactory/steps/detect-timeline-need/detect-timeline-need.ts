export async function executeDetectTimelineNeed(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const required = ["idea of the plan", "declared conversations", "your answers"];
  for (const key of required) {
    if (!(key in input)) {
      const error = new Error(`Missing required input: ${key}`) as Error & { code: string };
      error.code = "MISSING_REQUIRED_INPUT";
      throw error;
    }
  }

  const idea = input["idea of the plan"];
  const conversations = input["declared conversations"];
  const answers = input["your answers"];
  const text = [idea, conversations, answers].map(value => {
    if (typeof value === "string") return value;
    try { return JSON.stringify(value) ?? ""; } catch { return ""; }
  }).join(" ").toLowerCase();

  const temporal = /\b(over time|timeline|sequence|step[- ]by[- ]step|before|after|then|eventually|gradually|progress|ongoing|daily|weekly|monthly|yearly|first|next|later|phase|schedule|deadline|duration|by \w+day)\b/.test(text);
  const stepMatch = text.match(/\b(?:step|phase)\s*(\d+)\b/);
  const timeMatch = text.match(/\b(?:in|within|after|by|over)\s+(\d+\s*(?:minutes?|hours?|days?|weeks?|months?|years?))\b/);

  return {
    "needs a timeline": temporal,
    "step": stepMatch ? Number(stepMatch[1]) : temporal ? "sequence" : "none",
    "time": timeMatch ? timeMatch[1] : temporal ? "unspecified" : "none",
    "path": temporal ? "timeline" : "direct"
  };
}