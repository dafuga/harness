type Deps = {
  fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
  model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
};

const MODEL_CODES = ["E_MODEL_FAILED", "E_MODEL_TIMEOUT", "E_BUDGET_CAP", "E_PAID_CALL_IN_MOCK"];

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const PROMPT = [
  "You are drawing factory.json for a service from a checked brief.",
  "Follow factory.json v1 exactly, as described by the factory-spec-schema fact.",
  "Use the checked-brief fact as the only source for the factory's name, summary, context, steps, permissions, interface, states, flows, failures and data.",
  "Required top-level fields: schemaVersion (1), name, summary, context, budget, permissions, steps, interface, states, flows, failures, data.",
  "Every ai step carries its model in ai.model, plus effort, fallbackOrder, promptFile, tools, spendCap, timeoutMs and validationCheck.",
  "Every code step lists inputs, outputs, placement, and any outsideActions, each of which must also appear in permissions.",
  "Every step has a mock entry so the factory can run without paid calls.",
  "Do not copy names or steps from any example; draw only what the brief asks for.",
  "Reply with an object whose field \"factory.json\" holds the complete factory.json as a JSON object. Reply with no prose and use no tools.",
].join("\n");

export async function executeDrawFactory(
  input: Record<string, unknown>,
  deps: Deps,
): Promise<Record<string, unknown>> {
  const facts: Record<string, unknown> = {
    "checked-brief": input["checked-brief"],
    "factory-spec-schema": input["factory-spec-schema"],
  };

  let reply: unknown;
  try {
    reply = await deps.model({ prompt: PROMPT, facts });
  } catch (e) {
    const code = (e as { code?: unknown } | null)?.code;
    if (typeof code === "string" && MODEL_CODES.includes(code)) throw e;
    throw fail("E_MODEL_FAILED", "model call failed: " + (e instanceof Error ? e.message : String(e)));
  }

  if (!isPlainObject(reply)) {
    throw fail("E_OUTPUT_NOT_JSON_OBJECT", "model reply is not an object");
  }

  const errField = reply["error"];
  if (typeof errField === "string" && MODEL_CODES.includes(errField)) {
    throw fail(errField, "model reported " + errField);
  }

  let value: unknown;
  if (Object.prototype.hasOwnProperty.call(reply, "factory.json")) {
    value = reply["factory.json"];
  } else if ("schemaVersion" in reply) {
    value = reply;
  } else {
    throw fail("E_OUTPUT_NOT_JSON_OBJECT", "model reply has no factory.json");
  }

  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      throw fail("E_OUTPUT_NOT_JSON_OBJECT", "factory.json is not valid JSON");
    }
  }
  if (!isPlainObject(value)) {
    throw fail("E_OUTPUT_NOT_JSON_OBJECT", "factory.json is not a JSON object");
  }

  try {
    await deps.fs("write-design-dir", {
      path: "factory.json",
      content: JSON.stringify(value, null, 2),
    });
  } catch (e) {
    throw fail(
      "E_DESIGN_DIR_WRITE_FAILED",
      "could not write factory.json: " + (e instanceof Error ? e.message : String(e)),
    );
  }

  return { "factory.json": value };
}
