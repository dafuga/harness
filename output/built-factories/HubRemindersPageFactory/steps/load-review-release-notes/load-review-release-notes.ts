export async function executeLoadReviewReleaseNotes(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const malformed = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    malformed("MALFORMED_REQUEST: input must be an object");
  }
  if (!("reviewReleaseNotes" in input) || input.reviewReleaseNotes === undefined || input.reviewReleaseNotes === null) {
    malformed("MALFORMED_REQUEST: reviewReleaseNotes is required");
  }
  return { reviewReleaseNotesResult: input.reviewReleaseNotes };
}
