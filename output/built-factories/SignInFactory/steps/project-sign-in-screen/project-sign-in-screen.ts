export async function executeProjectSignInScreen(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!Object.prototype.hasOwnProperty.call(input, "status")) {
    throw Object.assign(new Error("Missing required input: status"), { code: "UNAVAILABLE" });
  }
  if (!Object.prototype.hasOwnProperty.call(input, "hasEmailProof")) {
    throw Object.assign(new Error("Missing required input: hasEmailProof"), { code: "NULL_APPROVAL_CODE" });
  }

  const status = input.status as { actor?: unknown; configured?: unknown; clientId?: unknown } | null | undefined;
  let screen: string;
  if (status == null) {
    screen = "checking";
  } else if (status.actor) {
    screen = "signed-in";
  } else if (status.configured === false || !status.clientId) {
    screen = "unavailable";
  } else if (input.hasEmailProof === true) {
    screen = "email-proof";
  } else {
    screen = "google";
  }

  return { screen };
}