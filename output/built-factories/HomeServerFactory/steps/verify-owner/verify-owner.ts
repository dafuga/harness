export async function executeVerifyOwner(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: number): never => {
    const error = new Error(String(code)) as Error & { code: number };
    error.code = code;
    throw error;
  };
  const route = input["route"];
  const method = input["method"];
  const session = input["owner-session"];
  if (route == null || method == null || session == null) fail(400);
  if (typeof method !== "string" || !method.trim() || typeof route !== "object" || Array.isArray(route) || typeof session !== "object" || Array.isArray(session)) fail(400);
  const r = route as Record<string, unknown>;
  const s = session as Record<string, unknown>;
  const owner = r.ownerId ?? r.owner ?? r["owner-id"];
  const subject = s.ownerId ?? s.userId ?? s.subject ?? s["owner-id"];
  if (typeof owner !== "string" || !owner || typeof subject !== "string" || !subject) fail(400);
  const granted = owner === subject;
  if (!granted && method.toUpperCase() !== "GET") fail(404);
  return { "owner-verification": { granted } };
}