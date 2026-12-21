// @harness-uid u_sbz3zzk4fx
// Permanent tombstone for old clients, including installed versions of Tracker.
export async function runSharedChecks(..._args: unknown[]) {
	console.error('retired: use harness test units');
	return 1;
}
if (import.meta.main) process.exitCode = await runSharedChecks();
