export async function executeValidateRequestAndEmitReadIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  const request = input.request;
  const correlationId = input["correlation id"];
  if (request === undefined || request === null || correlationId === undefined || correlationId === null) {
    fail("SIGNED_ANSWER_INVALID");
  }

  if (typeof request !== "object" || Array.isArray(request)) {
    fail("SIGNED_ANSWER_INVALID");
  }
  const typedRequest = request as Record<string, unknown>;
  const account = typedRequest.account;
  const scope = typedRequest.scope;
  if (typeof account !== "string" || account.length === 0 || typeof scope !== "string" || scope.length === 0) {
    fail("SIGNED_ANSWER_INVALID");
  }
  if (typeof correlationId !== "string" || correlationId.length === 0) {
    fail("SIGNED_ANSWER_INVALID");
  }

  return {
    "read intent": {
      account,
      scope,
      "correlation id": correlationId
    }
  };
}