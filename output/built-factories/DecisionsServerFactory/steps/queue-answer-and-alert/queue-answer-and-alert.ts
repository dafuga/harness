export async function executeQueueAnswerAndAlert(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  const answer = input["answer-or-held-status"];
  const rowId = input["outbox-row-id"];
  const generation = input["fence-generation"];

  if (answer === undefined || rowId === undefined || generation === undefined) {
    fail("INVALID_ACK");
  }

  if (typeof rowId !== "string" || rowId.length === 0 || typeof generation !== "number" || !Number.isSafeInteger(generation) || generation < 0) {
    fail("INVALID_RECEIPT");
  }

  return {
    "outbox-write-intent": {
      "outbox-row-id": rowId,
      "fence-generation": generation,
      "answer-or-held-status": answer
    }
  };
}