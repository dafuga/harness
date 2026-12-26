function fail(code: string): never {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  throw error;
}

function filledText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function checkCaller(input: Record<string, unknown>): string {
  if (!Object.prototype.hasOwnProperty.call(input, "authenticated-caller")) fail("UNAUTHENTICATED");
  if (!Object.prototype.hasOwnProperty.call(input, "chief-inbox-receipt")) fail("INVALID_RECEIPT");
  const caller = input["authenticated-caller"];
  if (caller === null || caller === undefined || caller === "") fail("UNAUTHENTICATED");
  if (typeof caller !== "string") fail("FOREIGN_CALLER");
  return caller;
}

export async function executePickUpQuestion(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const caller = checkCaller(input);
  const receipt = input["chief-inbox-receipt"];
  if (receipt === null || typeof receipt !== "object" || Array.isArray(receipt)) fail("INVALID_RECEIPT");

  const r = receipt as Record<string, unknown>;
  const receiptCaller = r["authenticated-caller"] ?? r["caller"];
  if (receiptCaller !== undefined && receiptCaller !== caller) fail("FOREIGN_CALLER");

  const acknowledgementId = r["acknowledgement-id"] ?? r["acknowledgementId"] ?? r["ack-id"];
  const waitingQuestionId = r["waiting-question-id"] ?? r["waitingQuestionId"] ?? r["question-id"];
  const hostRead = r["host-read"] ?? r["hostRead"];
  if (!filledText(acknowledgementId) || !filledText(waitingQuestionId) || hostRead !== true) fail("INVALID_ACK");

  return {
    "pickup-intent": {
      type: "pickup-question",
      caller,
      "acknowledgement-id": acknowledgementId,
      "waiting-question-id": waitingQuestionId
    }
  };
}
