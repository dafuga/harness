// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { CommandFailureInput } from './nativeTrackerCli.types';

/** The package.json check entry point the current runner gate requires. */
export const LANDING_GATE_CHECK = 'bun src/cli/index.ts test units';
/** The retired gate a stale runner still expects. */
export const RETIRED_LANDING_GATE_CHECK = 'bun scripts/shared-checks.ts';

/**
 * A terminal exact-candidate landing failure. Carries everything the durable
 * failure receipt needs (candidate, base, runner revision, failing
 * prerequisite) so the hub can page Chief of Staff even after this run exits.
 */
export class LandingCheckFailure extends ExpectedCliError {
	readonly head: string;
	readonly base: string;
	readonly runnerRevision: string;
	readonly prerequisite: string;
	readonly detail: string;
	constructor(input: {
		head: string;
		base: string;
		runnerRevision: string;
		prerequisite: string;
		detail: string;
	}) {
		super(input.detail.slice(0, 600));
		this.head = input.head;
		this.base = input.base;
		this.runnerRevision = input.runnerRevision;
		this.prerequisite = input.prerequisite;
		this.detail = input.detail.slice(0, 600);
	}
}

export type LandingGate = 'units' | 'shared-checks' | 'unknown';

/** Classify a candidate's landing gate from its check script and unit runner file. */
export function candidateLandingGate(
	checkScript: string | undefined,
	hasCheckUnitRun: boolean
): LandingGate {
	if (checkScript === LANDING_GATE_CHECK && hasCheckUnitRun) return 'units';
	if (checkScript === RETIRED_LANDING_GATE_CHECK) return 'shared-checks';
	return 'unknown';
}

/** The tracker ref named as the failing prerequisite in a gate or unit failure, if any. */
export function landingFailurePrerequisite(detail: string, fallback: string): string {
	const tokens = detail.toLowerCase().match(/\b[a-z0-9]{6,10}\b/g) ?? [];
	const ref = tokens.find((token) => /\d/.test(token));
	return ref ?? fallback;
}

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
