export async function executeVerifySignedAnswer(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const request = input["trusted stored request"];
  const answer = input["signed answer"];

  if (request === undefined || request === null) {
    throw Object.assign(new Error("Trusted stored request is missing"), { code: "READ_RECEIPT_MISMATCH" });
  }
  if (answer === undefined || answer === null) {
    throw Object.assign(new Error("Signed answer is missing"), { code: "SIGNED_ANSWER_INVALID" });
  }

  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

  if (!isObject(request) || !isObject(answer)) {
    throw Object.assign(new Error("Signed answer or request has an invalid shape"), { code: "SIGNED_ANSWER_INVALID" });
  }

  if (typeof request.id !== "string" || !("payload" in request)) {
    throw Object.assign(new Error("Trusted stored request is invalid"), { code: "READ_RECEIPT_MISMATCH" });
  }

  const requestId = answer.requestId ?? answer.request_id;
  if (requestId !== request.id) {
    throw Object.assign(new Error("Signed answer does not match the stored request"), { code: "READ_RECEIPT_MISMATCH" });
  }

  const answerPayload = answer.payload;
  if (JSON.stringify(answerPayload) !== JSON.stringify(request.payload)) {
    throw Object.assign(new Error("Signed answer scope does not match the stored request"), { code: "READ_RECEIPT_MISMATCH" });
  }

  const signature = answer.signature;
  if (typeof signature !== "string" || signature.length === 0 || answer.valid === false || answer.signatureValid === false) {
    throw Object.assign(new Error("Signed answer is invalid"), { code: "SIGNED_ANSWER_INVALID" });
  }

  const expiresAt = answer.expiresAt ?? answer.expires_at;
  if (expiresAt !== undefined) {
    const expiry = typeof expiresAt === "number" ? expiresAt : Date.parse(String(expiresAt));
    if (!Number.isFinite(expiry) || expiry <= Date.now()) {
      throw Object.assign(new Error("Signed answer is expired or has invalid expiry"), { code: "SIGNED_ANSWER_INVALID" });
    }
  }

  const writeIntent = answer["write intent"] ?? {
    requestId: request.id,
    payload: answerPayload,
    signature,
  };
  if (writeIntent === null || writeIntent === undefined) {
    throw Object.assign(new Error("Write intent is invalid"), { code: "WRITE_RECEIPT_MISMATCH" });
  }

  return { "write intent": writeIntent };
}
