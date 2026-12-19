// @harness-uid u_ucbos7kmyv
import type {
	TrackerHostFailureCause,
	TrackerHostFailureDiagnostic,
	TrackerHostFailurePhase
} from '../TrackerHostProcessAdapter.types';
import { TrackerHostProcessError } from './TrackerHostProcessError';

const allowedHostFailurePhases = new Set<TrackerHostFailurePhase>([
	'host-command',
	'host-driver',
	'host-start',
	'provider-check',
	'checkout',
	'tmux-launch',
	'trust-confirm',
	'tmux-probe'
]);

const allowedHostFailureCauses = new Set<TrackerHostFailureCause>([
	'spawn',
	'timeout',
	'open-pipes',
	'output-limit',
	'cancelled',
	'signal',
	'stdin-error',
	'stream-error',
	'nonzero-exit',
	'invalid-json'
]);

export function trackerHostFailureDiagnostic(
	error: Error | string | null | undefined
): TrackerHostFailureDiagnostic | undefined {
	if (!(error instanceof TrackerHostProcessError)) return undefined;
	return sanitizeDiagnostic({ phase: error.phase, cause: error.causeCode });
}

export function formatTrackerHostDiagnostic(diagnostic?: TrackerHostFailureDiagnostic): string {
	const safe = sanitizeDiagnostic(diagnostic);
	if (!safe) return '';
	const parts = [safe.phase && `phase=${safe.phase}`, safe.cause && `cause=${safe.cause}`].filter(
		Boolean
	);
	return `[${parts.join(' ')}]`;
}

export function extractTrackerHostDiagnostic(
	text?: string | null
): TrackerHostFailureDiagnostic | undefined {
	if (!text) return undefined;
	const match = /\[(?:phase=([a-z-]+))?\s*(?:cause=([a-z-]+))?\]/.exec(text);
	if (!match) return undefined;
	return sanitizeDiagnostic({
		phase: match[1] as TrackerHostFailurePhase | undefined,
		cause: match[2] as TrackerHostFailureCause | undefined
	});
}

function sanitizeDiagnostic(
	diagnostic?: TrackerHostFailureDiagnostic
): TrackerHostFailureDiagnostic | undefined {
	if (!diagnostic) return undefined;
	const phase =
		diagnostic.phase && allowedHostFailurePhases.has(diagnostic.phase)
			? diagnostic.phase
			: undefined;
	const cause =
		diagnostic.cause && allowedHostFailureCauses.has(diagnostic.cause)
			? diagnostic.cause
			: undefined;
	return phase || cause ? { ...(phase && { phase }), ...(cause && { cause }) } : undefined;
}
