export async function executeHandleOpenChat3(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared: string[] = ["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"];
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = declared.indexOf(code) >= 0 ? code : "CHAT_REQUEST_FAILED";
    throw err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("INVALID_INPUT", "Input must be an object.");
  const openChat3 = (input as Record<string, unknown>).openChat3;
  const homeChatInput = (input as Record<string, unknown>).HomeChatInput;
  if (openChat3 === undefined || openChat3 === null || openChat3 === "") fail("MISSING_FIELD", "openChat3 is required.");
  if (homeChatInput === undefined || homeChatInput === null || homeChatInput === "") fail("MISSING_FIELD", "HomeChatInput is required.");
  if (typeof homeChatInput !== "object" || Array.isArray(homeChatInput)) fail("INVALID_INPUT", "HomeChatInput must be an object.");
  if (Object.keys(homeChatInput as Record<string, unknown>).length === 0) fail("MISSING_FIELD", "HomeChatInput must not be empty.");
  if (typeof openChat3 === "object" && !Array.isArray(openChat3) && Object.keys(openChat3 as Record<string, unknown>).length === 0) fail("INVALID_INPUT", "openChat3 must not be empty.");
  if (!deps || typeof deps.model !== "function") fail("CHAT_REQUEST_FAILED", "Model is unavailable.");
  let reply: unknown;
  try {
    reply = await deps.model({ prompt: "Handle openChat3 by posting HomeChatInput to POST /api/hub-home/chat and returning HomeChatReceipt.", facts: { openChat3: openChat3, HomeChatInput: homeChatInput } });
  } catch (err) {
    if (err instanceof Error) throw err;
    fail("CHAT_REQUEST_FAILED", "Model call failed.");
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) fail("CHAT_REQUEST_FAILED", "Model reply must be an object.");
  const replyObj = reply as Record<string, unknown>;
  let candidate: Record<string, unknown> = replyObj;
  if (candidate.HomeChatReceipt === undefined && candidate.output && typeof candidate.output === "object" && !Array.isArray(candidate.output)) candidate = candidate.output as Record<string, unknown>;
  if (candidate.HomeChatReceipt === undefined && candidate.result && typeof candidate.result === "object" && !Array.isArray(candidate.result)) candidate = candidate.result as Record<string, unknown>;
  const refusalCode = (value: unknown): string => {
    if (typeof value === "string" && declared.indexOf(value) >= 0) return value;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const inner = value as Record<string, unknown>;
      if (typeof inner.code === "string" && declared.indexOf(inner.code) >= 0) return inner.code;
    }
    return "CHAT_REQUEST_FAILED";
  };
  if (candidate.error !== undefined && candidate.error !== null && candidate.error !== "") fail(refusalCode(candidate.code !== undefined ? candidate.code : candidate.error), "Model refused the chat request.");
  if (candidate.refused === true || candidate.refusal !== undefined) fail(refusalCode(candidate.code), "Model refused the chat request.");
  if ((candidate.status === "refused" || candidate.status === "error" || candidate.status === "failed") && candidate.HomeChatReceipt === undefined) fail(refusalCode(candidate.code), "Model refused the chat request.");
  if (candidate.HomeChatReceipt === undefined) fail("CHAT_REQUEST_FAILED", "Model reply is missing HomeChatReceipt.");
  const receipt = candidate.HomeChatReceipt;
  if (receipt === null || receipt === "" || Array.isArray(receipt)) fail("CHAT_REQUEST_FAILED", "Model reply HomeChatReceipt is invalid.");
  if (typeof receipt === "object" && Object.keys(receipt as Record<string, unknown>).length === 0) fail("CHAT_REQUEST_FAILED", "Model reply HomeChatReceipt is invalid.");
  if (typeof receipt !== "object" && typeof receipt !== "string") fail("CHAT_REQUEST_FAILED", "Model reply HomeChatReceipt is invalid.");
  return { HomeChatReceipt: receipt };
}
