function throwCoded(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function cloneValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return Array.isArray(value)
      ? [...value]
      : { ...(value as Record<string, unknown>) };
  }
}

export async function executeHandleClaude(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throwCoded("MALFORMED_REQUEST", "claudeRequest is required");
  }
  if (!("claudeRequest" in input)) {
    throwCoded("MALFORMED_REQUEST", "claudeRequest is required");
  }
  const request: unknown = input.claudeRequest;
  if (request === undefined || request === null) {
    throwCoded("MALFORMED_REQUEST", "claudeRequest is required");
  }
  if (typeof request === "string" && request.trim() === "") {
    throwCoded("MALFORMED_REQUEST", "claudeRequest must not be empty");
  }
  if (typeof request !== "string" && (typeof request !== "object" || Array.isArray(request))) {
    throwCoded("MALFORMED_REQUEST", "claudeRequest must be a string or an object");
  }
  if (input.unauthorizedResponseData === true) {
    throwCoded("UNAUTHORIZED_RESPONSE_DATA", "unauthorized response data was supplied");
  }
  if (typeof request === "object" && request !== null) {
    const record = request as Record<string, unknown>;
    if (
      record.unauthorizedResponseData === true ||
      record.responseDataUnauthorized === true ||
      "__unauthorizedResponseData" in record
    ) {
      throwCoded("UNAUTHORIZED_RESPONSE_DATA", "unauthorized response data was supplied");
    }
  }
  const clonedRequest = cloneValue(request);
  let claudeResult: Record<string, unknown>;
  if (typeof request === "string") {
    claudeResult = {
      port: "claude",
      handled: true,
      mock: input.mock === true,
      prompt: request.trim(),
      request: clonedRequest,
    };
  } else {
    const record = request as Record<string, unknown>;
    claudeResult = {
      port: "claude",
      handled: true,
      mock: input.mock === true,
      fieldCount: Object.keys(record).length,
      request: clonedRequest,
    };
    if (typeof record.prompt === "string") {
      claudeResult.prompt = record.prompt.trim();
    }
    if (typeof record.message === "string") {
      claudeResult.message = record.message.trim();
    }
  }
  return { claudeResult };
}
