const required = ["idea of the plan", "declared conversations", "your answers"];
const temporalWords = /\b(over time|timeline|sequence|step[- ]by[- ]step|before|after|then|eventually|gradually|progress|ongoing|daily|weekly|monthly|yearly|first|next|later|phase|schedule|deadline|duration|by \w+day)\b/;

function requireInputs(input: Record<string, unknown>): void {
  const missing = required.find((key) => !(key in input));
  if (missing === undefined) return;
  const error = new Error(`Missing required input: ${missing}`) as Error & { code: string };
  error.code = "MISSING_REQUIRED_INPUT";
  throw error;
}

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  try { return JSON.stringify(value) ?? ""; } catch { return ""; }
}

function stepOf(text: string, temporal: boolean): number | string {
  const stepMatch = text.match(/\b(?:step|phase)\s*(\d+)\b/);
  if (stepMatch) return Number(stepMatch[1]);
  return temporal ? "sequence" : "none";
}

function timeOf(text: string, temporal: boolean): string {
  const timeMatch = text.match(/\b(?:in|within|after|by|over)\s+(\d+\s*(?:minutes?|hours?|days?|weeks?|months?|years?))\b/);
  if (timeMatch) return timeMatch[1];
  return temporal ? "unspecified" : "none";
}

export async function executeDetectTimelineNeed(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  requireInputs(input);
  const text = required.map((key) => asText(input[key])).join(" ").toLowerCase();
  const temporal = temporalWords.test(text);
  return {
    "needs a timeline": temporal,
    "step": stepOf(text, temporal),
    "time": timeOf(text, temporal),
    "path": temporal ? "timeline" : "direct"
  };
}
