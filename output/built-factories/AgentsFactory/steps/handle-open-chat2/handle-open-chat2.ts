export async function executeHandleOpenChat2(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const malformed = (message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    return error;
  };

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw malformed("Missing or malformed request input.");
  }

  const openChat2 = (input as Record<string, unknown>).openChat2;

  if (openChat2 === undefined || openChat2 === null) {
    throw malformed("Missing required input: openChat2.");
  }

  let body: Record<string, unknown>;

  if (typeof openChat2 === "string") {
    const message = openChat2.trim();
    if (!message) {
      throw malformed("openChat2 message must be a non-empty string.");
    }
    body = { message };
  } else if (typeof openChat2 === "object" && !Array.isArray(openChat2)) {
    const value = openChat2 as Record<string, unknown>;
    if (Object.keys(value).length === 0) {
      throw malformed("openChat2 must contain at least one field.");
    }
    const messageField = value.message ?? value.text ?? value.prompt;
    if (messageField !== undefined) {
      if (typeof messageField !== "string" || !messageField.trim()) {
        throw malformed("openChat2 message must be a non-empty string.");
      }
    }
    if (value.title !== undefined && (typeof value.title !== "string" || !value.title.trim())) {
      throw malformed("openChat2 title must be a non-empty string.");
    }
    if (value.conversationId !== undefined && (typeof value.conversationId !== "string" || !value.conversationId.trim())) {
      throw malformed("openChat2 conversationId must be a non-empty string.");
    }
    body = { ...value };
    if (typeof body.message === "string") {
      body.message = body.message.trim();
    }
  } else {
    throw malformed("openChat2 must be a non-empty string or an object.");
  }

  return {
    openChat2Request: {
      method: "POST",
      path: "/api/hub-home/chat",
      url: "/api/hub-home/chat",
      body,
    },
  };
}
