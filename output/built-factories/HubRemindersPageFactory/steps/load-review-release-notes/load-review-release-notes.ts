export async function executeLoadReviewReleaseNotes(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared = ["invalid-request", "unauthorized", "forbidden", "personal-unavailable"] as const;
  type Declared = (typeof declared)[number];
  const fail = (code: Declared): never => { const e = new Error(code) as Error & { code: string }; e.code = code; throw e; };
  const mapCode = (raw: unknown): Declared => { if (typeof raw === "string") { if ((declared as readonly string[]).includes(raw)) return raw as Declared; const l = raw.toLowerCase(); if (l.includes("unauthor")) return "unauthorized"; if (l.includes("personal")) return "personal-unavailable"; if (l.includes("forbid") || l.includes("refus") || l.includes("permission") || l.includes("denied")) return "forbidden"; if (l.includes("invalid")) return "invalid-request"; } return "invalid-request"; };
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("invalid-request");
  const snapshot = (input as Record<string, unknown>).snapshot;
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) fail("invalid-request");
  const reminders = (snapshot as Record<string, unknown>).reminders;
  if (!Array.isArray(reminders)) fail("invalid-request");
  for (const r of reminders) { if (!r || typeof r !== "object" || Array.isArray(r)) fail("invalid-request"); }
  if (!deps || typeof deps.model !== "function") fail("invalid-request");
  let reply: Record<string, unknown>;
  try { reply = await deps.model({ prompt: "Select the Review release notes reminder from facts['snapshot.reminders']. Return only {reviewReleaseNotes} with that existing reminder unchanged, or reviewReleaseNotes null if none exists. Do not invent rows. If the action is not authorized, return an error or refusal with code forbidden or unauthorized.", facts: { "snapshot.reminders": reminders } }); } catch (e) { throw e; }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) fail("invalid-request");
  const errVal = reply.error;
  if (errVal) { if (typeof errVal === "string" && errVal.trim()) fail(mapCode(errVal)); if (typeof errVal === "object" && !Array.isArray(errVal)) { const o = errVal as Record<string, unknown>; fail(mapCode(o.code ?? o.error ?? o.message ?? o.type)); } fail("invalid-request"); }
  if (reply.refused === true || reply.denied === true) fail(mapCode(reply.code ?? reply.refusal ?? "forbidden"));
  if (typeof reply.refusal === "string" && reply.refusal) fail(mapCode(reply.refusal));
  if (typeof reply.status === "string" && (reply.status === "refused" || reply.status === "error" || reply.status === "denied")) fail(mapCode(reply.code ?? reply.status));
  if (typeof reply.code === "string" && reply.code && (declared as readonly string[]).includes(reply.code)) fail(reply.code as Declared);
  if (typeof reply.code === "string" && reply.code && /refus|forbid|unauthor|denied|permission/i.test(reply.code)) fail(mapCode(reply.code));
  if (!("reviewReleaseNotes" in reply)) fail("invalid-request");
  return { reviewReleaseNotes: reply.reviewReleaseNotes };
}
