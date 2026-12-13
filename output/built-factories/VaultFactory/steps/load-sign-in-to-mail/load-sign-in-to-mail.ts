export async function executeLoadSignInToMail(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const malformed = (message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = "MALFORMED_REQUEST";
    return err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw malformed("MALFORMED_REQUEST: input must be an object containing signInToMail");
  }
  const raw = (input as Record<string, unknown>).signInToMail;
  if (raw === undefined || raw === null) {
    throw malformed("MALFORMED_REQUEST: signInToMail is required");
  }
  let signInToMailRequest: Record<string, unknown>;
  if (typeof raw === "string") {
    const value = raw.trim();
    if (!value) {
      throw malformed("MALFORMED_REQUEST: signInToMail must not be empty");
    }
    signInToMailRequest = { type: "signInToMail", signInToMail: value };
  } else if (typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (Object.keys(obj).length === 0) {
      throw malformed("MALFORMED_REQUEST: signInToMail must not be empty");
    }
    signInToMailRequest = { type: "signInToMail", ...obj, signInToMail: obj };
  } else {
    throw malformed("MALFORMED_REQUEST: signInToMail must be a string or an object");
  }
  return { signInToMailRequest };
}
