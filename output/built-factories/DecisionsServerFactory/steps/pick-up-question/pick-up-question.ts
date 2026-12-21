export async function executePickUpQuestion(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  if (!Object.prototype.hasOwnProperty.call(input, "authenticated-caller")) fail("UNAUTHENTICATED");
  if (!Object.prototype.hasOwnProperty.call(input, "chief-inbox-receipt")) fail("INVALID_RECEIPT");

  const caller = input["authenticated-caller"];
  const receipt = input["chief-inbox-receipt"];
  if (caller === null || caller === undefined || caller === "") fail("UNAUTHENTICATED");
  if (typeof caller !== "string") fail("FOREIGN_CALLER");
  if (receipt === null || typeof receipt !== "object" || Array.isArray(receipt)) fail("INVALID_RECEIPT");

  const r = receipt as Record<string, unknown>;
  const receiptCaller = r["authenticated-caller"] ?? r["caller"];
  if (receiptCaller !== undefined && receiptCaller !== caller) fail("FOREIGN_CALLER");

  const acknowledgementId = r["acknowledgement-id"] ?? r["acknowledgementId"] ?? r["ack-id"];
  const waitingQuestionId = r["waiting-question-id"] ?? r["waitingQuestionId"] ?? r["question-id"];
  const hostRead = r["host-read"] ?? r["hostRead"];
  if (typeof acknowledgementId !== "string" || acknowledgementId.length === 0 || typeof waitingQuestionId !== "string" || waitingQuestionId.length === 0 || hostRead !== true) fail("INVALID_ACK");

  return {
    "pickup-intent": {
      type: "pickup-question",
      caller,
      "acknowledgement-id": acknowledgementId,
      "waiting-question-id": waitingQuestionId
    }
  };
}