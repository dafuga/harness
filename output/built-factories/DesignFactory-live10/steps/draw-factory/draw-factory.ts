const MODEL_ERRORS = ["E_MODEL_FAILED", "E_MODEL_TIMEOUT", "E_BUDGET_CAP", "E_PAID_CALL_IN_MOCK"];

function codedError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function extractFactory(reply: unknown): Record<string, unknown> {
  if (!isPlainObject(reply)) {
    throw codedError("E_OUTPUT_NOT_JSON_OBJECT", "model reply is not a JSON object");
  }
  let candidate: unknown = reply["factory.json"];
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      throw codedError("E_OUTPUT_NOT_JSON_OBJECT", "factory.json is not valid JSON");
    }
  }
  if (!isPlainObject(candidate)) {
    throw codedError("E_OUTPUT_NOT_JSON_OBJECT", "factory.json is not a JSON object");
  }
  return candidate;
}

export async function executeDrawFactory(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
    model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const facts: Record<string, unknown> = {
    "checked-brief": input["checked-brief"],
    "factory-spec-schema": input["factory-spec-schema"],
  };

  const prompt = [
    "You are drawing factory.json for a design factory.",
    "Read the checked brief and draw the factory as a single JSON object that follows factory.json v1,",
    "exactly as described by the factory-spec-schema.",
    "Use only the facts given. Do not call tools or take any other action.",
    "Reply with an object whose field \"factory.json\" holds the factory JSON object.",
  ].join("\n");

  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({ prompt, facts });
  } catch (e) {
    const code = e && typeof (e as { code?: unknown }).code === "string" ? (e as { code: string }).code : "";
    if (MODEL_ERRORS.includes(code)) throw e;
    throw codedError("E_MODEL_FAILED", e instanceof Error ? e.message : "model call failed");
  }

  const factory = extractFactory(reply);

  try {
    await deps.fs("write-design-dir", {
      path: "factory.json",
      content: JSON.stringify(factory, null, 2),
    });
  } catch (e) {
    throw codedError(
      "E_DESIGN_DIR_WRITE_FAILED",
      e instanceof Error ? e.message : "could not write factory.json to the design dir"
    );
  }

  return { "factory.json": factory };
}
