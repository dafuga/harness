const KNOWN_MODEL_ERRORS = ["E_MODEL_FAILED", "E_MODEL_TIMEOUT", "E_BUDGET_CAP", "E_PAID_CALL_IN_MOCK"];

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code?: string };
  e.code = code;
  return e;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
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

  const prompt =
    "You are drawing factory.json from the checked brief. " +
    "Follow the factory.json v1 schema given in the facts (factory-spec-schema) exactly. " +
    "Use only the checked-brief for content. Do not use any tools. " +
    "Reply with an object whose field \"factory.json\" holds the factory spec as a single JSON object.";

  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({ prompt, facts });
  } catch (err) {
    const code = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
    if (typeof code === "string" && KNOWN_MODEL_ERRORS.indexOf(code) >= 0) {
      throw err;
    }
    throw fail("E_MODEL_FAILED", "model call failed: " + (err instanceof Error ? err.message : String(err)));
  }

  if (!isPlainObject(reply)) {
    throw fail("E_OUTPUT_NOT_JSON_OBJECT", "model reply is not an object");
  }

  let factory: unknown = reply["factory.json"];
  if (typeof factory === "string") {
    try {
      factory = JSON.parse(factory);
    } catch (_e) {
      throw fail("E_OUTPUT_NOT_JSON_OBJECT", "factory.json is not valid JSON");
    }
  }
  if (!isPlainObject(factory)) {
    throw fail("E_OUTPUT_NOT_JSON_OBJECT", "factory.json is not a JSON object");
  }

  let written: Record<string, unknown>;
  try {
    written = await deps.fs("write-design-dir", {
      path: "factory.json",
      content: JSON.stringify(factory, null, 2),
    });
  } catch (err) {
    throw fail(
      "E_DESIGN_DIR_WRITE_FAILED",
      "could not write factory.json: " + (err instanceof Error ? err.message : String(err))
    );
  }
  if (isPlainObject(written) && written["ok"] === false) {
    throw fail("E_DESIGN_DIR_WRITE_FAILED", "design dir write was rejected");
  }

  return { "factory.json": factory };
}