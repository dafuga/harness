export async function executeEmitSpeechTranscriptionRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("SEND_FAILED", "Missing required input: unsent-text");
  }
  const nested = input["unsent-text"];
  const candidate = nested ?? (typeof input["text"] === "string" ? input : undefined);
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    fail("SEND_FAILED", "Missing required input: unsent-text");
  }
  const unsent = candidate as Record<string, unknown>;
  const text = unsent["text"];
  if (typeof text !== "string" || text.trim().length === 0) {
    fail("MISSING_SENT_RECEIPT", "Missing required unsent-text text for speech transcription request");
  }
  const rawId = unsent["id"];
  const sourceId = typeof rawId === "string" && rawId.length > 0 ? rawId : null;
  const rawStatus = unsent["status"];
  const status = typeof rawStatus === "string" && rawStatus.length > 0 ? rawStatus : "unsent";
  const request: Record<string, unknown> = {
    type: "speech-transcription-request",
    intent: "EmitSpeechTranscriptionRequest",
    id: sourceId ? `speech-transcription-request:${sourceId}` : "speech-transcription-request:unsent-text",
    source: "unsent-text",
    sourceId,
    text,
    status,
  };
  const agentOrTask = unsent["agent-or-task"];
  if (typeof agentOrTask === "string" && agentOrTask.length > 0) {
    request["agent-or-task"] = agentOrTask;
    request["agentOrTask"] = agentOrTask;
  }
  return { "speech-transcription-request": request };
}
