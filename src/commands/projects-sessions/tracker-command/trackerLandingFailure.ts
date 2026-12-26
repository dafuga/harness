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

/** Keep child logs local. Only forward known preflight outcomes, never arbitrary stderr. */
export function landingRefusal(output: string) {
	if (
		/Shared focused check entry point from tzd4cw|tracker land needs harness test units/i.test(
			output
		)
	)
		return 'obsolete shared-check prerequisite';
	if (
		/exact (?:candidate |shared )?checks? (?:are |is )?(?:pending|queued|running)|queued behind |must be retried/i.test(
			output
		)
	)
		return undefined;
	if (/Unit receipt does not match|unit receipt could not be read/i.test(output))
		return 'invalid exact-check receipt';
	if (
		/^(?:validate-request|read-change|prepare-change):|LandFactory returned no receipt/im.test(
			output
		)
	)
		return 'preflight refused';
	try {
		const result = JSON.parse(output);
		if (result?.status === 'refused') return 'preflight refused';
	} catch {
		// Normal land output is plain text.
	}
	return undefined;
}
