export async function executeVerifyReadReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };
  const intents = input["read-intents"];
  if (!Array.isArray(intents) || intents.length === 0) fail("FORBIDDEN_SCOPE");

  const receiptNames = ["projectsReceipt", "membersReceipt", "githubRepositoriesReceipt", "githubStatusReceipt"];
  for (const name of receiptNames) {
    if (input[name] === undefined || input[name] === null) fail("MISSING_RECEIPT");
  }

  const intent = intents[0] as Record<string, unknown>;
  const operation = "service.projectsserverfactory-verify-read-receipts";
  const actor = intent.account;
  const correlationId = intent.correlationId;
  if (typeof actor !== "string" || typeof correlationId !== "string" || typeof intent.scope !== "string") fail("FORBIDDEN_SCOPE");

  const receipts = receiptNames.map(name => input[name] as Record<string, unknown>);
  for (const receipt of receipts) {
    if (receipt.ok === false || receipt.success === false || receipt.error !== undefined) fail("HOST_READ_FAILED");
  }

  const projectReceipt = receipts[0];
  const projectData = projectReceipt.data ?? projectReceipt.value ?? projectReceipt.result;
  const project = (projectData && typeof projectData === "object" ? projectData : projectReceipt) as Record<string, unknown>;
  const projectId = project.id ?? project.projectId ?? intent.projectId ?? intent.project;
  if (projectId === undefined) fail("RECEIPT_MISMATCH");

  for (const receipt of receipts) {
    const boundOperation = receipt.operation ?? receipt.operationId ?? receipt.service;
    const boundActor = receipt.actor ?? receipt.account ?? receipt.user;
    const boundProject = receipt.projectId ?? receipt.project ?? receipt.resourceId;
    const boundCorrelation = receipt.correlationId ?? receipt.correlation_id;
    if (boundOperation !== operation || boundActor !== actor || boundProject !== projectId || boundCorrelation !== correlationId) fail("RECEIPT_MISMATCH");
  }

  const membersData = receipts[1].data ?? receipts[1].value ?? receipts[1].result;
  const members = Array.isArray(membersData) ? membersData : (membersData && typeof membersData === "object" ? ((membersData as Record<string, unknown>).members ?? (membersData as Record<string, unknown>).data) : undefined);
  const isMember = Array.isArray(members) && members.some((member: unknown) => {
    if (typeof member === "string") return member === actor;
    if (member && typeof member === "object") {
      const m = member as Record<string, unknown>;
      return (m.account ?? m.user ?? m.actor) === actor;
    }
    return false;
  });
  if (!isMember) fail("NOT_MEMBER");

  const allowedScopes = project.allowedScopes ?? project.scopes;
  if (Array.isArray(allowedScopes) && !allowedScopes.includes(intent.scope)) fail("FORBIDDEN_SCOPE");
  if (project.scope !== undefined && project.scope !== intent.scope) fail("FORBIDDEN_SCOPE");

  return { "scoped-read-data": { project: projectData, members: membersData, githubRepositories: receipts[2].data ?? receipts[2].value ?? receipts[2].result, githubStatus: receipts[3].data ?? receipts[3].value ?? receipts[3].result } };
}