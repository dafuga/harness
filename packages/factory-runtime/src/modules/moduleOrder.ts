// @harness-uid u_sakwwa2fu2
const acts = new Set(['read-source', 'apply-change-once', 'send-command', 'reserve-limit']);
const guards = new Set(['check-access', 'verify-signature']);

/** Why a server factory line is unsafe: it reaches data or the outside before any guard. */
export function moduleOrderProblem(line: readonly string[]): string | undefined {
	const guard = line.findIndex((name) => guards.has(name));
	const open = line.find((name, index) => acts.has(name) && (guard < 0 || index < guard));
	return open ? `${open} runs before check-access or verify-signature` : undefined;
}
