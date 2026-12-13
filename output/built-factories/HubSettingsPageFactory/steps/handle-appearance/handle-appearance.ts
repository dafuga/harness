export async function executeHandleAppearance(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => { const error = new Error(message) as Error & { code: string }; error.code = code; return error; };
  if (!deps || typeof deps.model !== "function") { throw fail("STEP_FAILURE", "Model dependency is unavailable"); }
  let reply: unknown;
  try { reply = await deps.model({ prompt: "Handle the appearance setting. Return only the appearance output field or a refusal.", facts: { ...(input || {}) } }); } catch (cause) { const code = (cause as { code?: unknown } | null)?.code; if (code === "API_FAILURE" || code === "STEP_FAILURE") { throw cause; } const message = cause instanceof Error ? cause.message : "Model call failed"; throw fail("API_FAILURE", message); }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) { throw fail("STEP_FAILURE", "Model reply must be an object"); }
  const data = reply as Record<string, unknown>;
  if (data.refused === true || data.refusal === true || data.action === "refused" || data.status === "refused" || data.decision === "refused" || data.outcome === "refused") { throw fail("STEP_FAILURE", typeof data.reason === "string" && data.reason ? data.reason : "Appearance action refused"); }
  if (typeof data.error === "string" && data.error) { throw fail(data.error === "API_FAILURE" || data.error === "STEP_FAILURE" ? data.error : "STEP_FAILURE", data.error); }
  const appearance = data.appearance;
  if (typeof appearance === "string") { if (!appearance.trim()) { throw fail("STEP_FAILURE", "Model reply is missing appearance"); } } else if (!appearance || typeof appearance !== "object" || Array.isArray(appearance)) { throw fail("STEP_FAILURE", "Model reply is missing appearance"); }
  return { appearance };
}
