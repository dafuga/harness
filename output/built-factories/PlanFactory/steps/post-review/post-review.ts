export async function executePostReview(input: Record<string, unknown>, deps: { "git-commit-local": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "playwright-capture": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "read-design": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "read-recorded-replies": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "registry-push": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "review-ref-push": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "tracker-flag": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "tracker-follow": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "tracker-read": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "write-plan-files": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message);
    (err as Error & { code: string }).code = code;
    throw err;
  };
  if (!input || typeof input !== "object") {
    fail("INVALID_INPUTS", "Invalid inputs");
  }
  const rawCommit = input["plan-commit"];
  if (typeof rawCommit !== "string" || rawCommit.trim() === "") {
    fail("INVALID_INPUTS", "plan-commit is missing");
  }
  const rawName = input["plan-name"];
  if (typeof rawName !== "string" || rawName.trim() === "") {
    fail("INVALID_INPUTS", "plan-name is missing");
  }
  const planCommit = (rawCommit as string).trim();
  const planName = (rawName as string).trim();
  const rawFollow = input["follow-flag"];
  let follow = false;
  if (rawFollow === undefined || rawFollow === null || rawFollow === false || rawFollow === 0 || rawFollow === "false") {
    follow = false;
  } else if (rawFollow === true || rawFollow === 1 || rawFollow === "true") {
    follow = true;
  } else {
    fail("INVALID_INPUTS", "follow-flag is invalid");
  }
  const reviewRef = "refs/harness/build-plans/" + planCommit;
  const pushResult = await deps["review-ref-push"]("push", { ref: reviewRef });
  if (pushResult["ok"] === false) {
    fail("LOCAL_WRITE_FAILED", "Review ref push failed");
  }
  const pushedRef = typeof pushResult["ref"] === "string" && pushResult["ref"] !== "" ? (pushResult["ref"] as string) : reviewRef;
  const flagBody = "Review plan: " + planName;
  const flagResult = await deps["tracker-flag"]("flag", { item: planName, body: flagBody });
  if (flagResult["ok"] === false) {
    fail("VALIDATION_FAILED", "Tracker flag failed");
  }
  const flagItem = typeof flagResult["item"] === "string" && flagResult["item"] !== "" ? (flagResult["item"] as string) : planName;
  let approvalResult = "not-requested";
  if (follow) {
    const followResult = await deps["tracker-follow"]("follow", { item: flagItem });
    const content = typeof followResult["content"] === "string" ? (followResult["content"] as string) : "";
    const normalized = content.trim().toLowerCase();
    if (normalized.includes("not approved") || normalized.includes("rejected") || normalized.includes("changes requested")) {
      fail("DESIGN_NOT_APPROVED", "Design not approved");
    }
    if (normalized.includes("approved")) {
      approvalResult = "approved";
    } else if (normalized === "") {
      approvalResult = "pending";
    } else {
      approvalResult = content.trim();
    }
  }
  return {
    "review-ref": pushedRef,
    "review-flag": flagItem,
    "approval-result": approvalResult
  };
}