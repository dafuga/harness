export async function executeProjectMoment(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const unavailable = () => ({ "what to draw now": null, "endings you have seen": [], "availability state": "unavailable" });
  if (!("typed server reply" in input) || input["typed server reply"] === undefined) {
    const error = new Error("Typed server reply is required") as Error & { code: string };
    error.code = "UNAVAILABLE";
    throw error;
  }
  const reply = input["typed server reply"];
  if (reply === null || typeof reply !== "object" || Array.isArray(reply) || Object.keys(reply).length === 0) return unavailable();
  const data = reply as Record<string, unknown>;
  if (data.error || data.ok === false || data.status === "error" || data.status === "unavailable") return unavailable();
  return {
    "what to draw now": data["what to draw now"] ?? data.whatToDrawNow ?? data.currentDrawing ?? null,
    "endings you have seen": data["endings you have seen"] ?? data.endingsYouHaveSeen ?? data.seenEndings ?? [],
    "availability state": "available"
  };
}