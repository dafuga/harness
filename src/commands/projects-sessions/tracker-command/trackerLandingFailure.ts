// @harness-uid u_r7qgepnoax
import type { CommandFailureInput } from './nativeTrackerCli.types';

/** Bounded cause of a failed landing command: exit code, signal and the last stderr lines. */
export function describeCommandFailure(error: CommandFailureInput): string {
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

/** Append the JSON receipt detail from stdout when a shared check exits non-zero. */
export function describeCheckFailure(result: { stdout: string; reason: string }): string {
	const detail = receiptFailureDetail(result.stdout);
	return detail ? `${result.reason}: ${detail}` : result.reason;
}

function receiptFailureDetail(stdout: string): string | undefined {
	const trimmed = stdout.trim();
	if (!trimmed) return undefined;
	const detailFrom = (text: string) => {
		try {
			const parsed = JSON.parse(text) as { detail?: unknown };
			return typeof parsed.detail === 'string' && parsed.detail.trim()
				? parsed.detail.trim().slice(0, 300)
				: undefined;
		} catch {
			return undefined;
		}
	};
	const whole = detailFrom(trimmed);
	if (whole) return whole;
	const lines = trimmed.split('\n').filter(Boolean);
	for (let i = lines.length - 1; i >= 0; i--) {
		if (!lines[i].startsWith('{')) continue;
		const line = detailFrom(lines[i]);
		if (line) return line;
	}
	return undefined;
}
