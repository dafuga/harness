export async function executeHandleOpenChat(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST: input must be an object");
  }
  const openChat = (input as Record<string, unknown>).openChat;
  if (openChat === undefined || openChat === null) {
    fail("MALFORMED_REQUEST: openChat is required");
  }
  let body: Record<string, unknown>;
  if (typeof openChat === "string") {
    const value = openChat.trim();
    if (!value) {
      fail("MALFORMED_REQUEST: openChat must not be empty");
    }
    body = { chatId: value, openChat: value };
  } else if (typeof openChat === "object" && !Array.isArray(openChat)) {
    const value = openChat as Record<string, unknown>;
    if (Object.keys(value).length === 0) {
      fail("MALFORMED_REQUEST: openChat must not be empty");
    }
    body = { ...value };
  } else {
    fail("MALFORMED_REQUEST: openChat must be a string or an object");
  }
  const openChatRequest = {
    method: "POST",
    path: "/api/hub-home/chat",
    url: "/api/hub-home/chat",
    headers: { "Content-Type": "application/json" },
    body,
  };
  return { openChatRequest };
}
