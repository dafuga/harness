export async function executeLandWaveParts(input: Record<string, unknown>, deps: { 'git-commit': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'git-push-build-branch': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'registry-git-push': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowedCodes: string[] = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const asString = (value: unknown): string | undefined => typeof value === 'string' && value.length > 0 ? value : undefined;
  const fail = (code: string, message: string): never => { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; };
  const mapError = (err: unknown, fallbackCode: string, fallbackMessage: string): Error => {
    let rawCode: string | undefined;
    let rawMessage: string | undefined;
    if (err instanceof Error) { rawMessage = err.message; const c = (err as Error & { code?: unknown }).code; if (typeof c === 'string') { rawCode = c; } }
    else if (isRecord(err)) { const c = err['code']; if (typeof c === 'string') { rawCode = c; } const m = err['message']; if (typeof m === 'string') { rawMessage = m; } }
    const code = rawCode !== undefined && allowedCodes.indexOf(rawCode) >= 0 ? rawCode : fallbackCode;
    const created = new Error(rawMessage !== undefined && rawMessage.length > 0 ? rawMessage : fallbackMessage) as Error & { code: string };
    created.code = code;
    return created;
  };
  const source = isRecord(input) ? input : {};
  const testResultRaw = source['part-test-result'];
  const generatedRaw = source['generated-part'];
  const receiptRaw = source['build-receipt'];
  if (!isRecord(testResultRaw)) { fail('PAGE_TEST_FAILED', 'part-test-result is required to land wave parts'); }
  if (!isRecord(generatedRaw)) { fail('PAGE_TEST_FAILED', 'generated-part is required to land wave parts'); }
  if (!isRecord(receiptRaw)) { fail('PLAN_NOT_APPROVED', 'build-receipt is required to land wave parts'); }
  const testResult: Record<string, unknown> = testResultRaw as Record<string, unknown>;
  const generated: Record<string, unknown> = generatedRaw as Record<string, unknown>;
  const receipt: Record<string, unknown> = receiptRaw as Record<string, unknown>;
  const testStatusRaw = asString(testResult['status']);
  const testStatus = testStatusRaw ? testStatusRaw.toLowerCase() : undefined;
  if (testResult['passed'] === false || testResult['ready'] === false) { fail('PAGE_TEST_FAILED', 'part-test-result does not indicate passed parts'); }
  if (testStatus === 'failed' || testStatus === 'rejected' || testStatus === 'error') { fail('PAGE_TEST_FAILED', 'part-test-result does not indicate passed parts'); }
  const checks = testResult['checks'];
  if (Array.isArray(checks)) { for (const check of checks) { if (isRecord(check) && check['passed'] === false) { fail('PAGE_TEST_FAILED', 'part-test-result contains a failed check'); } } }
  if (!(testResult['passed'] === true || testStatus === 'passed')) { fail('PAGE_TEST_FAILED', 'part-test-result does not indicate passed parts'); }
  const genStatusRaw = asString(generated['status']);
  const genStatus = genStatusRaw ? genStatusRaw.toLowerCase() : undefined;
  if (genStatus === 'failed' || genStatus === 'rejected' || genStatus === 'error') { fail('PAGE_TEST_FAILED', 'generated-part is not ready to land'); }
  const testPartId = asString(testResult['partId']) || asString(testResult['id']);
  const generatedPartId = asString(generated['partId']) || asString(generated['id']);
  if (testPartId && generatedPartId && testPartId !== generatedPartId) { fail('PAGE_TEST_FAILED', 'generated-part does not match part-test-result'); }
  const partIdRaw = testPartId || generatedPartId;
  if (!partIdRaw) { fail('PAGE_TEST_FAILED', 'part-test-result does not identify a part to land'); }
  const partId: string = partIdRaw as string;
  const hostValues: (string | undefined)[] = [asString(testResult['host']), asString(generated['host'])];
  for (const hostValue of hostValues) { if (hostValue && hostValue.toLowerCase() === 'unavailable') { fail('HOST_UNAVAILABLE', 'host is unavailable for landing wave parts'); } }
  if (testResult['hostAvailable'] === false || generated['hostAvailable'] === false) { fail('HOST_UNAVAILABLE', 'host is unavailable for landing wave parts'); }
  const branchRaw = asString(receipt['branch']);
  if (!branchRaw) { fail('PLAN_NOT_APPROVED', 'build-receipt does not include a build branch'); }
  const branch: string = branchRaw as string;
  if (receipt['ok'] === false) { fail('PLAN_NOT_APPROVED', 'build-receipt is invalid'); }
  const receiptStatusRaw = asString(receipt['status']);
  const receiptStatus = receiptStatusRaw ? receiptStatusRaw.toLowerCase() : undefined;
  if (receiptStatus === 'failed' || receiptStatus === 'rejected' || receiptStatus === 'error' || receiptStatus === 'invalid' || receiptStatus === 'pending' || receiptStatus === 'draft') { fail('PLAN_NOT_APPROVED', 'build-receipt is invalid'); }
  const testPlanId = asString(testResult['planId']);
  const generatedPlanId = asString(generated['planId']);
  const receiptPlanId = asString(receipt['planId']);
  if (receiptPlanId && ((testPlanId && testPlanId !== receiptPlanId) || (generatedPlanId && generatedPlanId !== receiptPlanId))) { fail('PLAN_NOT_APPROVED', 'plan identifiers do not match build-receipt'); }
  const testBuildId = asString(testResult['buildId']);
  const generatedBuildId = asString(generated['buildId']);
  const receiptBuildId = asString(receipt['buildId']) || asString(receipt['id']);
  if (receiptBuildId && ((testBuildId && testBuildId !== receiptBuildId) || (generatedBuildId && generatedBuildId !== receiptBuildId))) { fail('PLAN_NOT_APPROVED', 'build identifiers do not match build-receipt'); }
  const title = asString(testResult['title']) || asString(generated['title']) || partId;
  const paths: string[] = [partId];
  const commitMessage = `Land wave part ${partId}: ${title}`;
  let commitReply: Record<string, unknown>;
  try { commitReply = await deps['git-commit']('commit', { paths: paths.slice(), message: commitMessage }); } catch (err) { throw mapError(err, 'PUSH_REJECTED', 'git-commit failed while landing wave parts'); }
  if (!isRecord(commitReply)) { fail('PUSH_REJECTED', 'git-commit did not return a commit'); }
  const landedCommitRaw = asString(commitReply['commit']);
  if (!landedCommitRaw) { fail('PUSH_REJECTED', 'git-commit did not return a commit'); }
  const landedCommit: string = landedCommitRaw as string;
  let pushReply: Record<string, unknown>;
  try { pushReply = await deps['git-push-build-branch']('push', { branch: branch }); } catch (err) { throw mapError(err, 'PUSH_REJECTED', 'git-push-build-branch failed while pushing the build branch'); }
  if (!isRecord(pushReply)) { fail('PUSH_REJECTED', 'git-push-build-branch did not return a result'); }
  if (pushReply['ok'] === false) { fail('PUSH_REJECTED', 'git-push-build-branch rejected the build branch push'); }
  const pushedBranch = asString(pushReply['branch']) || branch;
  const registryMessage = `Mark wave part ${partId} EXISTING in registry`;
  let registryReply: Record<string, unknown>;
  try { registryReply = await deps['registry-git-push']('push', { paths: paths.slice(), message: registryMessage }); } catch (err) { throw mapError(err, 'REGISTRY_SETTLE_FAILED', 'registry-git-push failed while marking wave parts EXISTING'); }
  if (!isRecord(registryReply)) { fail('REGISTRY_SETTLE_FAILED', 'registry-git-push did not return a result'); }
  if (registryReply['ok'] === false) { fail('REGISTRY_SETTLE_FAILED', 'registry-git-push failed to mark wave parts EXISTING'); }
  const registryCommit = asString(registryReply['commit']) || landedCommit;
  const landedParts: Record<string, unknown> = { id: partId, partId: partId, title: title, status: 'landed', landed: true, ok: true, existing: true, registryStatus: 'EXISTING', branch: pushedBranch, buildBranch: branch, pushed: true, commit: landedCommit, registryCommit: registryCommit, paths: paths.slice(), parts: paths.slice(), partIds: paths.slice(), landedParts: paths.slice(), items: paths.slice(), markedExisting: paths.slice() };
  const waveId = asString(testResult['waveId']) || asString(generated['waveId']);
  if (waveId) { landedParts['waveId'] = waveId; }
  const buildId = receiptBuildId || testBuildId || generatedBuildId;
  if (buildId) { landedParts['buildId'] = buildId; }
  const planId = receiptPlanId || testPlanId || generatedPlanId;
  if (planId) { landedParts['planId'] = planId; }
  const host = asString(testResult['host']) || asString(generated['host']);
  if (host) { landedParts['host'] = host; }
  const trackerId = asString(receipt['trackerId']) || asString(receipt['trackerItemId']) || asString(receipt['item']);
  if (trackerId) { landedParts['trackerId'] = trackerId; }
  return { 'landed-parts': landedParts };
}
