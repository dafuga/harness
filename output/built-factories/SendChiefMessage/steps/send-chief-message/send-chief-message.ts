function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeSendChiefMessage(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_INPUT", "Input must be an object.");
  }
  const keys = Object.keys(input);
  const allowed = new Set(["id", "text"]);
  for (const key of keys) {
    if (!allowed.has(key)) {
      fail("MALFORMED_INPUT", `Unexpected input key: ${key}`);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(input, "id") || !Object.prototype.hasOwnProperty.call(input, "text")) {
    fail("MALFORMED_INPUT", "Missing required input: id and text are required.");
  }
  const id: unknown = input["id"];
  const text: unknown = input["text"];
  if (typeof id !== "string") {
    fail("MALFORMED_INPUT", "Input id must be a string.");
  }
  if (typeof text !== "string") {
    fail("MALFORMED_INPUT", "Input text must be a string.");
  }
  if ((id as string).trim() === "") {
    fail("MALFORMED_INPUT", "Input id must not be blank.");
  }
  if ((text as string).trim() === "") {
    fail("BLANK_TEXT", "Input text must not be blank.");
  }
  const request: Record<string, unknown> = {
    method: "POST",
    path: "/api/hub-home/chat",
    body: {
      id: id as string,
      agentId: "cos",
      itemId: "cos",
      kind: "message",
      question: null,
      text: text as string,
    },
  };
  const output: Record<string, unknown> = { request };
  return output;
}
