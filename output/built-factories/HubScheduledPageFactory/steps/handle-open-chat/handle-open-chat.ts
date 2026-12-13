export async function executeHandleOpenChat(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw fail("MALFORMED_REQUEST", "input must be an object containing openChatRequest");
  }
  const openChatRequest = (input as Record<string, unknown>).openChatRequest;
  if (!openChatRequest || typeof openChatRequest !== "object" || Array.isArray(openChatRequest)) {
    throw fail("MALFORMED_REQUEST", "openChatRequest is required and must be an object");
  }
  const request = openChatRequest as Record<string, unknown>;
  if (Object.keys(request).length === 0) {
    throw fail("MALFORMED_REQUEST", "openChatRequest must not be empty");
  }
  if (request.authorized === false) {
    throw fail("UNAUTHORIZED_RESPONSE_DATA", "openChatRequest is not authorized");
  }
  const authorization = request.authorization;
  if (authorization && typeof authorization === "object" && !Array.isArray(authorization)) {
    const auth = authorization as Record<string, unknown>;
    if (auth.authorized === false || auth.allowed === false || auth.permitted === false) {
      throw fail("UNAUTHORIZED_RESPONSE_DATA", "openChatRequest authorization was refused");
    }
  }
  if (request.unauthorized === true) {
    throw fail("UNAUTHORIZED_RESPONSE_DATA", "openChatRequest is marked unauthorized");
  }
  const stringFields = ["hubId", "chatId", "threadId", "conversationId", "channelId", "actorId", "userId", "title", "message", "action"];
  for (const field of stringFields) {
    const value = request[field];
    if (value !== undefined && value !== null && (typeof value !== "string" || value.trim() === "")) {
      throw fail("MALFORMED_REQUEST", "openChatRequest." + field + " must be a non-empty string when supplied");
    }
  }
  const hasIdentifier = ["hubId", "chatId", "threadId", "conversationId", "channelId"].some((field) => typeof request[field] === "string" && (request[field] as string).trim() !== "");
  if (!hasIdentifier && !request.title && !request.participants && !request.context && !request.metadata) {
    throw fail("MALFORMED_REQUEST", "openChatRequest must include a hub, chat, thread, conversation, or channel identifier");
  }
  const body: Record<string, unknown> = { action: "openChat" };
  for (const [key, value] of Object.entries(request)) {
    if (key === "authorized" || key === "authorization" || key === "unauthorized" || key === "mock") continue;
    if (value === undefined) continue;
    body[key] = value;
  }
  body.action = typeof body.action === "string" && (body.action as string).trim() !== "" ? body.action : "openChat";
  const openChatApiRequest: Record<string, unknown> = {
    method: "POST",
    url: "/api/hub-home/chat",
    path: "/api/hub-home/chat",
    headers: { "Content-Type": "application/json" },
    body,
  };
  return { openChatApiRequest };
}
