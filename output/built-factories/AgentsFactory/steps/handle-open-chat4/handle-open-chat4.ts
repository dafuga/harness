export async function executeHandleOpenChat4(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const malformed = (message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    return error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw malformed("MALFORMED_REQUEST: input must be an object containing openChat4");
  }
  const openChat4 = input.openChat4;
  let body: unknown;
  if (typeof openChat4 === "string") {
    if (openChat4.trim().length === 0) {
      throw malformed("MALFORMED_REQUEST: openChat4 must be a non-empty string or a non-empty object");
    }
    body = { chatId: openChat4 };
  } else if (openChat4 !== null && typeof openChat4 === "object" && !Array.isArray(openChat4)) {
    if (Object.keys(openChat4 as Record<string, unknown>).length === 0) {
      throw malformed("MALFORMED_REQUEST: openChat4 must be a non-empty string or a non-empty object");
    }
    body = { ...(openChat4 as Record<string, unknown>) };
  } else {
    throw malformed("MALFORMED_REQUEST: openChat4 is required and must be a non-empty string or a non-empty object");
  }
  return {
    openChat4Request: {
      method: "POST",
      path: "/api/hub-home/chat",
      body,
    },
  };
}
