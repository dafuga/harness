export async function executeValidateFeedback(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err: Error & { code: string } = Object.assign(new Error(message), { code });
    throw err;
  };
  const rawFeedback = input["feedback-text"];
  const feedbackText = typeof rawFeedback === "string" ? rawFeedback.trim() : "";
  if (!feedbackText) {
    fail("EMPTY_FEEDBACK", "Feedback text is required and must not be empty.");
  }
  const rawCategory = input["category"];
  let category: string | null = null;
  if (rawCategory !== undefined && rawCategory !== null && !(typeof rawCategory === "string" && rawCategory.trim() === "")) {
    if (typeof rawCategory !== "string") {
      fail("INVALID_CATEGORY", "Category must be one of: bug, design, idea.");
    }
    const normalized = String(rawCategory).trim().toLowerCase();
    if (normalized !== "bug" && normalized !== "design" && normalized !== "idea") {
      fail("INVALID_CATEGORY", "Category must be one of: bug, design, idea.");
    }
    category = normalized;
  }
  const pageContext = input["page-context"] !== undefined ? input["page-context"] : null;
  const validatedFeedback = {
    "feedback-text": feedbackText,
    feedbackText,
    text: feedbackText,
    category,
    "page-context": pageContext,
    pageContext,
  };
  return { "validated-feedback": validatedFeedback };
}
