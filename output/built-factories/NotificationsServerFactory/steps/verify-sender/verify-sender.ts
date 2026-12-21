export async function executeVerifySender(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: number, message: string): never => {
    const error = new Error(message) as Error & { code: number };
    error.code = code;
    throw error;
  };
  const request = input["request"];
  const readiness = input["readiness result"];
  const proof = input["Tracker sender proof"];
  if (!request || typeof request !== "object") fail(400, "Missing request");
  if (!readiness || typeof readiness !== "object") fail(400, "Missing readiness result");
  if ((readiness as Record<string, unknown>).ready !== true) fail(403, "Request is not ready");
  if (!proof || typeof proof !== "object") fail(401, "Missing sender proof");
  const senderProof = proof as Record<string, unknown>;
  if (senderProof.valid !== true && senderProof.verified !== true) fail(401, "Invalid sender proof");
  return { "sender verification": { verified: true } };
}