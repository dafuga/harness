// @harness-uid u_r7qgepnoax
/** Bounded cause of a failed landing command: exit code, signal and the last stderr lines. */
export function describeCommandFailure(error: unknown): string {
	const e = (error && typeof error === 'object' ? error : {}) as Record<string, unknown>;
	const stderr =
		typeof e.stderr === 'string'
			? e.stderr
					.split('\n')
					.map((line) => line.trim())
					.filter(Boolean)
					.slice(-3)
					.join(' | ')
			: '';
	const parts = [
		e.code !== undefined && e.code !== null && `exit ${String(e.code)}`,
		e.signal && `signal ${String(e.signal)}`,
		stderr.slice(-300)
	].filter(Boolean);
	return parts.length ? ` (${parts.join('; ')})` : '';
}
