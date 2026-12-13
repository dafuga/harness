function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

interface AskShape {
  itemId: string;
  agentId: string;
  question: string;
  options: unknown;
  confirm: unknown;
  stale: unknown;
}

export async function executeSubmitAnswer(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    return fail("MALFORMED_REQUEST", "Input must be an object.");
  }

  const askRaw: unknown = input["ask"];
  const choiceRaw: unknown = input["choice"];
  const answerIdRaw: unknown = input["answerId"];

  if (!isRecord(askRaw)) {
    return fail("MALFORMED_REQUEST", "ask is required and must be an object.");
  }
  if (!isRecord(choiceRaw)) {
    return fail("MALFORMED_REQUEST", "choice is required and must be an object.");
  }
  if (!isNonEmptyString(answerIdRaw)) {
    return fail("MALFORMED_REQUEST", "answerId is required and must be a non-empty string.");
  }

  const itemIdRaw: unknown = askRaw["itemId"];
  const agentIdRaw: unknown = askRaw["agentId"];
  const questionRaw: unknown = askRaw["question"];
  const optionsRaw: unknown = askRaw["options"];

  if (!isNonEmptyString(itemIdRaw)) {
    return fail("MALFORMED_REQUEST", "ask.itemId is required and must be a non-empty string.");
  }
  if (!isNonEmptyString(agentIdRaw)) {
    return fail("MALFORMED_REQUEST", "ask.agentId is required and must be a non-empty string.");
  }
  if (!isNonEmptyString(questionRaw)) {
    return fail("MALFORMED_REQUEST", "ask.question is required and must be a non-empty string.");
  }
  if (!Array.isArray(optionsRaw)) {
    return fail("MALFORMED_REQUEST", "ask.options is required and must be an array.");
  }

  const ask: AskShape = {
    itemId: itemIdRaw,
    agentId: agentIdRaw,
    question: questionRaw,
    options: optionsRaw,
    confirm: askRaw["confirm"],
    stale: askRaw["stale"],
  };
  const answerId: string = answerIdRaw;

  if (ask.stale === true) {
    return fail("STALE_QUESTION", "The question is stale and can no longer be answered.");
  }

  const options: unknown[] = optionsRaw as unknown[];
  const hasOption: boolean = "option" in choiceRaw;
  const hasText: boolean = "text" in choiceRaw;

  let text: string = "";
  let optionValue: number | undefined = undefined;
  let confirmedValue: true | undefined = undefined;

  if (hasOption) {
    const optionRaw: unknown = choiceRaw["option"];
    if (typeof optionRaw !== "number" || !Number.isInteger(optionRaw) || optionRaw < 1 || optionRaw > options.length) {
      return fail("OUT_OF_RANGE_CHOICE", "choice.option must be a 1-based index within ask.options.");
    }
    const selectedRaw: unknown = options[optionRaw - 1];
    if (!isRecord(selectedRaw)) {
      return fail("MALFORMED_REQUEST", "The selected option must be an object.");
    }
    const labelRaw: unknown = selectedRaw["label"];
    if (!isNonEmptyString(labelRaw)) {
      return fail("MALFORMED_REQUEST", "The selected option label must be a non-empty string.");
    }
    const needsConfirmation: boolean =
      ask.confirm === "deploy" || ask.confirm === "money" || ask.confirm === "secret" || ask.confirm === true;
    if (needsConfirmation) {
      if (choiceRaw["confirmed"] !== true) {
        return fail("CONFIRMATION_REQUIRED", "Confirmation is required before submitting this answer.");
      }
      confirmedValue = true;
    }
    text = labelRaw.trim();
    optionValue = optionRaw;
  } else if (hasText) {
    const textRaw: unknown = choiceRaw["text"];
    if (typeof textRaw !== "string") {
      return fail("INVALID_OTHER_ANSWER", "Other answer text must be a string.");
    }
    const trimmed: string = textRaw.trim();
    if (trimmed.length < 1 || trimmed.length > 2000) {
      return fail("INVALID_OTHER_ANSWER", "Other answer text must be between 1 and 2000 characters after trimming.");
    }
    text = trimmed;
  } else {
    return fail("MALFORMED_REQUEST", "choice must provide option or text.");
  }

  const body: Record<string, unknown> = {
    kind: "answer",
    id: answerId,
    itemId: ask.itemId,
    agentId: ask.agentId,
    question: ask.question,
    text: text,
  };
  if (optionValue !== undefined) {
    body["option"] = optionValue;
  }
  if (confirmedValue === true) {
    body["confirmed"] = true;
  }

  const answerRequest: Record<string, unknown> = {
    method: "POST",
    path: "/api/hub-home/chat",
    body: body,
  };

  return { answerRequest: answerRequest };
}
