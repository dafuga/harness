export async function executeBuildWriteResponse(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const data = input["verified-write-data"];
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  if (!Array.isArray(data)) fail("MISSING_RECEIPT");
  if (data.length === 0) return { projects: [], members: [], repository: null };

  const outputs: Record<string, unknown> = {};
  for (const name of ["projects", "members", "repository"]) {
    const record = data.find((item) => item !== null && typeof item === "object" && (
      (item as Record<string, unknown>).output === name ||
      (item as Record<string, unknown>).name === name ||
      (item as Record<string, unknown>).key === name
    )) as Record<string, unknown> | undefined;
    if (!record) fail("MISSING_RECEIPT");
    if (record.hostReadFailed === true || record.readFailed === true) fail("HOST_READ_FAILED");
    if (record.intent === undefined || record.receipt === undefined) fail("MISSING_RECEIPT");
    if (JSON.stringify(record.intent) !== JSON.stringify(record.receipt)) fail("RECEIPT_MISMATCH");
    outputs[name] = record.value;
  }
  return { projects: outputs.projects, members: outputs.members, repository: outputs.repository };
}