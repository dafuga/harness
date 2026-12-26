function fail(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkPresent(request: unknown, answer: unknown): void {
  if (request === undefined || request === null) fail("Trusted stored request is missing", "READ_RECEIPT_MISMATCH");
  if (answer === undefined || answer === null) fail("Signed answer is missing", "SIGNED_ANSWER_INVALID");
  if (!isObject(request) || !isObject(answer)) fail("Signed answer or request has an invalid shape", "SIGNED_ANSWER_INVALID");
}

function checkMatch(request: Record<string, unknown>, answer: Record<string, unknown>): void {
  if (typeof request.id !== "string" || !("payload" in request)) fail("Trusted stored request is invalid", "READ_RECEIPT_MISMATCH");
  const requestId = answer.requestId ?? answer.request_id;
  if (requestId !== request.id) fail("Signed answer does not match the stored request", "READ_RECEIPT_MISMATCH");
  if (JSON.stringify(answer.payload) !== JSON.stringify(request.payload)) fail("Signed answer scope does not match the stored request", "READ_RECEIPT_MISMATCH");
}

function checkSignature(answer: Record<string, unknown>): string {
  const signature = answer.signature;
  if (typeof signature !== "string" || signature.length === 0 || answer.valid === false || answer.signatureValid === false) fail("Signed answer is invalid", "SIGNED_ANSWER_INVALID");
  return signature;
}

function checkExpiry(answer: Record<string, unknown>): void {
  const expiresAt = answer.expiresAt ?? answer.expires_at;
  if (expiresAt === undefined) return;
  const expiry = typeof expiresAt === "number" ? expiresAt : Date.parse(String(expiresAt));
  if (!Number.isFinite(expiry) || expiry <= Date.now()) fail("Signed answer is expired or has invalid expiry", "SIGNED_ANSWER_INVALID");
}

export async function executeVerifySignedAnswer(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const request = input["trusted stored request"];
  const answer = input["signed answer"];
  checkPresent(request, answer);
  const trusted = request as Record<string, unknown>;
  const signed = answer as Record<string, unknown>;
  checkMatch(trusted, signed);
  const signature = checkSignature(signed);
  checkExpiry(signed);
  const writeIntent = signed["write intent"] ?? { requestId: trusted.id, payload: signed.payload, signature };
  if (writeIntent === null || writeIntent === undefined) fail("Write intent is invalid", "WRITE_RECEIPT_MISMATCH");
  return { "write intent": writeIntent };
}
