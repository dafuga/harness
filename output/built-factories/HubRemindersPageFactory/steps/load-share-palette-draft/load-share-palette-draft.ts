export async function executeLoadSharePaletteDraft(input: Record<string, unknown>, deps: { api: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared = ["invalid-request", "unauthorized", "forbidden", "personal-unavailable"];
  const fail = (code: string, message: string): never => { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; };
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("invalid-request", "input must be an object");
  const snapshot = input.snapshot as Record<string, unknown> | undefined;
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) fail("unauthorized", "snapshot is required");
  if (!Array.isArray(snapshot.reminders)) fail("invalid-request", "snapshot.reminders must be an array");
  const reply = await deps.model({ prompt: "Select the Share palette draft reminder from snapshot.reminders in the supplied authorized snapshot. Return only sharePaletteDraft copied from an existing reminder, or null if none exists. Do not invent rows and do not call any network. If selection is refused, return an error field with a declared error code.", facts: input });
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) fail("invalid-request", "model reply must be an object");
  const replyError = typeof reply.error === "string" ? reply.error : typeof reply.code === "string" && !("sharePaletteDraft" in reply) ? reply.code : undefined;
  if (replyError) fail(declared.includes(replyError) ? replyError : "forbidden", typeof reply.message === "string" ? reply.message : "model refused the request");
  if (!("sharePaletteDraft" in reply) || reply.sharePaletteDraft === undefined) fail("invalid-request", "model reply is missing sharePaletteDraft");
  return { sharePaletteDraft: reply.sharePaletteDraft };
}
