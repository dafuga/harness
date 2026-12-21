export async function executeAuthenticateAndAuthorize(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const request = input["authenticated-scoped-request"];
  if (request === undefined || request === null) {
    throw Object.assign(new Error("Missing authenticated-scoped-request"), { code: "UNAVAILABLE" });
  }

  if (typeof request !== "object" || Array.isArray(request)) {
    throw Object.assign(new Error("Invalid authenticated-scoped-request"), { code: "INVALID_CHANGE" });
  }

  const scopedRequest = request as Record<string, unknown>;
  if (scopedRequest.authorized === false || scopedRequest.authenticated === false || scopedRequest.authorized === "unauthorized") {
    throw Object.assign(new Error("Request is unauthorized"), { code: "UNAUTHORIZED" });
  }
  if (scopedRequest.valid === false || scopedRequest.validChange === false || scopedRequest.changeValid === false) {
    throw Object.assign(new Error("Request contains an invalid change"), { code: "INVALID_CHANGE" });
  }

  return { "authorized-request": request };
}