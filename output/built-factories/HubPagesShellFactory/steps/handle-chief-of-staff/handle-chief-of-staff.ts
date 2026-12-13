export async function executeHandleChiefOfStaff(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (): never => {
    const error = new Error("MALFORMED_REQUEST: chiefOfStaffRequest is missing or invalid") as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) fail();
  const request: unknown = (input as Record<string, unknown>).chiefOfStaffRequest;
  if (request === undefined || request === null) fail();
  if (typeof request === "string") {
    if (request.trim().length === 0) fail();
    return { chiefOfStaffResponse: { role: "assistant", content: request } };
  }
  if (typeof request !== "object" || Array.isArray(request)) fail();
  const req = request as Record<string, unknown>;
  if (Object.keys(req).length === 0) fail();
  if ("messages" in req) {
    const messages = req.messages;
    if (!Array.isArray(messages) || messages.length === 0) fail();
    for (const entry of messages as unknown[]) {
      if (entry === null || entry === undefined) fail();
      if (typeof entry === "string") {
        if (entry.trim().length === 0) fail();
      } else if (typeof entry === "object" && !Array.isArray(entry)) {
        const record = entry as Record<string, unknown>;
        const content = record.content;
        if (content !== undefined && typeof content !== "string") fail();
        if (content === undefined && record.message === undefined && record.text === undefined) fail();
      } else {
        fail();
      }
    }
  }
  let response: unknown;
  if (req.authorizedResponse !== undefined) {
    response = req.authorizedResponse;
  } else if ((input as Record<string, unknown>).authorizedResponse !== undefined) {
    response = (input as Record<string, unknown>).authorizedResponse;
  } else if (req.chiefOfStaffResponse !== undefined) {
    response = req.chiefOfStaffResponse;
  } else if (req.response !== undefined) {
    response = req.response;
  } else if (req.reply !== undefined) {
    response = req.reply;
  } else {
    let content = "";
    if (typeof req.message === "string" && req.message.trim().length > 0) content = req.message;
    else if (typeof req.prompt === "string" && req.prompt.trim().length > 0) content = req.prompt;
    else if (typeof req.query === "string" && req.query.trim().length > 0) content = req.query;
    else if (typeof req.text === "string" && req.text.trim().length > 0) content = req.text;
    else if (typeof req.content === "string" && req.content.trim().length > 0) content = req.content;
    else if (Array.isArray(req.messages) && req.messages.length > 0) {
      const last = (req.messages as unknown[])[(req.messages as unknown[]).length - 1];
      if (typeof last === "string") content = last;
      else if (last !== null && typeof last === "object") {
        const lastRecord = last as Record<string, unknown>;
        if (typeof lastRecord.content === "string") content = lastRecord.content;
        else if (typeof lastRecord.message === "string") content = lastRecord.message;
        else if (typeof lastRecord.text === "string") content = lastRecord.text;
      }
    }
    response = { role: "assistant", content: content.length > 0 ? content : "Chief of Staff acknowledged." };
  }
  if (response === undefined || response === null || response === "") fail();
  return { chiefOfStaffResponse: response };
}
