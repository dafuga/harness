export async function executeApplyClaimOrLanding(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const jobResult = input["job-result"];
  if (!jobResult || typeof jobResult !== "object" || Array.isArray(jobResult)) {
    throw Object.assign(new Error("Missing or invalid job-result"), { code: "INVALID_REQUEST" });
  }

  const result = jobResult as Record<string, unknown>;
  if (typeof result.peer !== "string" || typeof result.path !== "string" || typeof result.type !== "string" || typeof result.generation !== "number" || typeof result.status !== "string") {
    throw Object.assign(new Error("Invalid job-result fields"), { code: "INVALID_REQUEST" });
  }
  if (result.peer !== "peer-1") {
    throw Object.assign(new Error("Job result is for a different peer"), { code: "WRONG_PEER" });
  }
  if (result.generation !== 3) {
    throw Object.assign(new Error("Job result is from a stale generation"), { code: "STALE_GENERATION" });
  }
  if (result.type === "claim") {
    if (result.status !== "completed") {
      throw Object.assign(new Error("Claim job was not completed"), { code: "INVALID_REQUEST" });
    }
    return { decision: { action: "grant-claim", peer: result.peer, path: result.path, generation: result.generation } };
  }
  if (result.type === "landing") {
    if (result.status !== "completed") {
      throw Object.assign(new Error("Landing job was not completed"), { code: "INVALID_REQUEST" });
    }
    return { decision: { action: "advance-landing", peer: result.peer, generation: result.generation } };
  }
  throw Object.assign(new Error("Unsupported job result type"), { code: "INVALID_REQUEST" });
}
