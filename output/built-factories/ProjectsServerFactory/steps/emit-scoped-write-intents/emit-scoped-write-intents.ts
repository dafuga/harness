export async function executeEmitScopedWriteIntents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const authorized = input["authorized-request"] as Record<string, unknown> | undefined;
  if (!authorized || typeof authorized !== "object") {
    throw Object.assign(new Error("Missing authorized request"), { code: "MISSING_RECEIPT" });
  }

  const actor = authorized.actor as Record<string, unknown> | undefined;
  const scope = authorized.authorizedScope as Record<string, unknown> | undefined;
  const request = authorized.request as Record<string, unknown> | undefined;
  if (!actor || !scope || !request) {
    throw Object.assign(new Error("Missing authorization receipt"), { code: "MISSING_RECEIPT" });
  }
  if (actor.member !== true) {
    throw Object.assign(new Error("Actor is not a member"), { code: "NOT_MEMBER" });
  }
  if (typeof actor.account !== "string" || scope.account !== actor.account || scope.scope !== "projects" || request.scope !== "projects") {
    throw Object.assign(new Error("Authorization scope mismatch"), { code: "FORBIDDEN_SCOPE" });
  }

  const action = request.action;
  if (action === "list-projects") {
    return { "write-intents": [] };
  }
  if (action !== "create-project" && action !== "invite-project-member" && action !== "invite-member") {
    throw Object.assign(new Error("Unsupported scoped action"), { code: "RECEIPT_MISMATCH" });
  }

  const intent: Record<string, unknown> = {
    type: action === "create-project" ? "create-project" : "invite-project-member",
    account: actor.account,
    scope: "projects",
    correlationId: authorized.correlationId
  };
  if (typeof request.projectId === "string") intent.projectId = request.projectId;
  if (typeof request.inviteeAccount === "string") intent.inviteeAccount = request.inviteeAccount;
  return { "write-intents": [intent] };
}