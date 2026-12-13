function malformed(message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = "MALFORMED_REQUEST";
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clone(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  try {
    return JSON.parse(JSON.stringify(value)) as unknown;
  } catch {
    return value;
  }
}

function extractAccountResponse(request: Record<string, unknown>): Record<string, unknown> {
  const payloadKeys = [
    "response",
    "data",
    "body",
    "result",
    "hubHome",
    "home",
    "authorizedResponse",
    "responseData",
    "payload",
  ];
  for (const key of payloadKeys) {
    const candidate = request[key];
    if (isRecord(candidate) && Object.keys(candidate).length > 0) {
      return clone(candidate) as Record<string, unknown>;
    }
  }
  const account = request["account"];
  const directIdentityKeys = ["id", "accountId", "userId", "email", "name"];
  const hasDirectIdentity = directIdentityKeys.some((key) => key in request);
  if (isRecord(account) && Object.keys(account).length > 0 && !hasDirectIdentity) {
    return clone(account) as Record<string, unknown>;
  }
  return clone(request) as Record<string, unknown>;
}

export async function executeHandleAccount(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw malformed("input must be an object containing accountRequest");
  }
  const rawRequest = input["accountRequest"];
  if (rawRequest === undefined || rawRequest === null) {
    throw malformed("accountRequest is required");
  }
  let request: unknown = rawRequest;
  if (typeof rawRequest === "string") {
    const text = rawRequest.trim();
    if (text.length === 0) {
      throw malformed("accountRequest must not be empty");
    }
    try {
      request = JSON.parse(text) as unknown;
    } catch {
      throw malformed("accountRequest string must be valid JSON");
    }
  }
  if (!isRecord(request) || Object.keys(request).length === 0) {
    throw malformed("accountRequest must be a non-empty object");
  }
  const accountResponse = extractAccountResponse(request);
  if (!isRecord(accountResponse) || Object.keys(accountResponse).length === 0) {
    throw malformed("accountRequest does not contain account response data");
  }
  return { accountResponse };
}
