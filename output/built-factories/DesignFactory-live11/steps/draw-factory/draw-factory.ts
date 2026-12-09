function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code?: string };
  e.code = code;
  return e;
}

function codeOf(e: unknown): string | undefined {
  if (e && typeof e === "object") {
    const c = (e as { code?: unknown }).code;
    if (typeof c === "string" && c.length > 0) return c;
  }
  return undefined;
}

const PROMPT = [
  "You are drawing factory.json (schemaVersion 1) from the checked brief.",
  "Follow the factory-spec-schema exactly. Use only the facts given: checked-brief and factory-spec-schema.",
  "Required top-level fields: schemaVersion, name, summary, context, budget, permissions, steps, interface, states, flows, failures, data.",
  "Do not call tools. Do not invent outside actions that the brief does not call for.",
  "Reply with a JSON object whose field \"factory.json\" holds the complete factory.json as a JSON object.",
].join("\n");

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

  let reply: unknown;
  try {
    reply = await deps.model({ prompt: PROMPT, facts });
  } catch (e) {
    const code = codeOf(e);
    if (code) throw e;
    throw fail("E_MODEL_FAILED", e instanceof Error ? e.message : "model call failed");
  }

  if (!isPlainObject(reply)) {
    throw fail("E_OUTPUT_NOT_JSON_OBJECT", "model reply is not a JSON object");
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

  try {
    await deps.fs("write-design-dir", {
      path: "factory.json",
      content: JSON.stringify(factory, null, 2),
    });
  } catch (e) {
    throw fail(
      "E_DESIGN_DIR_WRITE_FAILED",
      e instanceof Error ? e.message : "could not write factory.json to the design dir"
    );
  }

  return { "factory.json": factory };
}