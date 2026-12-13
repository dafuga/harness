const ALLOWED = ["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"];
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isPlainObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function hasMeaningfulValue(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "boolean") return value === true;
  if (Array.isArray(value)) return value.length > 0;
  if (isPlainObject(value)) return Object.keys(value as Record<string, unknown>).length > 0;
  return false;
}
export async function executeHandleOpenChat4(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isPlainObject(input)) fail("INVALID_INPUT", "Input must be an object.");
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (!key.startsWith("$")) facts[key] = input[key];
  }
  if (!("openChat4" in facts) || facts["openChat4"] === undefined || facts["openChat4"] === null) fail("MISSING_FIELD", "Missing required field: openChat4.");
  if (!("HomeChatInput" in facts) || facts["HomeChatInput"] === undefined || facts["HomeChatInput"] === null) fail("MISSING_FIELD", "Missing required field: HomeChatInput.");
  if (!hasMeaningfulValue(facts["openChat4"])) fail("INVALID_INPUT", "Field openChat4 must be a non-empty value.");
  if (!hasMeaningfulValue(facts["HomeChatInput"])) fail("INVALID_INPUT", "Field HomeChatInput must be a non-empty value.");
  let reply: unknown;
  try {
    reply = await deps.model({ prompt: "POST /api/hub-home/chat HandleOpenChat4 using openChat4 and HomeChatInput. Return exactly HomeChatReceipt.", facts });
  } catch (err) {
    if (err instanceof Error) {
      const code = (err as Error & { code?: unknown }).code;
      if (typeof code === "string" && code.length > 0) throw err;
      fail("CHAT_REQUEST_FAILED", err.message || "Chat request failed.");
    }
    fail("CHAT_REQUEST_FAILED", "Chat request failed.");
  }
  if (!isPlainObject(reply)) fail("CHAT_REQUEST_FAILED", "Model reply must be an object.");
  const modelReply = reply as Record<string, unknown>;
  if (modelReply["refused"] === true) fail("CHAT_REQUEST_FAILED", typeof modelReply["reason"] === "string" ? modelReply["reason"] : "Chat request refused.");
  if (typeof modelReply["error"] === "string" && modelReply["error"].length > 0) {
    const code = modelReply["error"] as string;
    fail(ALLOWED.includes(code) ? code : "CHAT_REQUEST_FAILED", "Chat request failed.");
  }
  if (modelReply["code"] === "REFUSED" || modelReply["code"] === "REFUSED_ACTION") fail("CHAT_REQUEST_FAILED", "Chat request refused.");
  if (!("HomeChatReceipt" in modelReply) || modelReply["HomeChatReceipt"] === undefined || modelReply["HomeChatReceipt"] === null) fail("CHAT_REQUEST_FAILED", "Model reply is missing HomeChatReceipt.");
  const receipt = modelReply["HomeChatReceipt"];
  if (!isPlainObject(receipt)) fail("CHAT_REQUEST_FAILED", "HomeChatReceipt must be an object.");
  const receiptObj = receipt as Record<string, unknown>;
  if (receiptObj["status"] === "refused" || receiptObj["refused"] === true) fail("CHAT_REQUEST_FAILED", "Chat request refused.");
  return { HomeChatReceipt: receipt };
}
