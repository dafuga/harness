export async function executeReadPlansAndDesign(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const request = input.validatedRequest;
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    throw Object.assign(new Error("Invalid request"), { code: "INVALID_REQUEST" });
  }
  const req = request as Record<string, unknown>;
  if (req.operation !== "read" || req.resource !== "project-summary") {
    throw Object.assign(new Error("Invalid request"), { code: "INVALID_REQUEST" });
  }
  if (input.planDocumentReceipt == null || input.designReceipt == null) {
    throw Object.assign(new Error("Missing host receipt"), { code: "MISSING_HOST_RECEIPT" });
  }
  return { plans: { planDocumentReceipt: input.planDocumentReceipt, designReceipt: input.designReceipt } };
}