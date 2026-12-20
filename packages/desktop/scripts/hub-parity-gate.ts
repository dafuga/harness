// @harness-uid u_hubparitygate2
import { canonicalHubOrigin } from './build-main';
import { productionHubOrigin } from './ios-build-options';
import type {
	HubParityBlocker,
	HubParityEvidence,
	HubParityMode,
	HubParityVerdict
} from './hub-parity-gate.types';

export { productionHubOrigin } from './ios-build-options';
export {
	credentialKeyIn,
	parseHubParityEvidence,
	probeHubOrigin
} from './hub-parity-gate-evidence';
export const hubParityMaxAgeMs = 30 * 60_000;

function blocked(prerequisite: string, reason: string, dependency: string): HubParityBlocker {
	return { prerequisite, reason, dependency };
}

/** The canonical isolated origin a parity build must pin, or null when the text is not one. */
export function isolatedParityOrigin(origin: string): string | null {
	if (!origin || origin === productionHubOrigin) return null;
	try {
		return canonicalHubOrigin(origin);
	} catch {
		return null;
	}
}

function forbiddenBlockers(evidence: HubParityEvidence): HubParityBlocker[] {
	const out: HubParityBlocker[] = [];
	if (evidence.fixtureReplies)
		out.push(
			blocked(
				'forbidden-substitute',
				'fixture account replies presented as sign-in evidence',
				'use supported owner sign-in on the isolated Hub; fixture replies prove layout only'
			)
		);
	if (evidence.authBypass)
		out.push(
			blocked(
				'forbidden-substitute',
				'auth bypass presented as sign-in evidence',
				'use supported owner sign-in on the isolated Hub'
			)
		);
	if (evidence.origin === productionHubOrigin)
		out.push(
			blocked(
				'forbidden-substitute',
				'production Hub origin named for parity',
				'pin the build to an approved isolated nonproduction HTTPS origin'
			)
		);
	return out;
}

function pinBlockers(evidence: HubParityEvidence): HubParityBlocker[] {
	const out: HubParityBlocker[] = [];
	if (evidence.origin !== productionHubOrigin && !isolatedParityOrigin(evidence.origin))
		out.push(
			blocked(
				'pinnedOrigin',
				'no canonical isolated HTTPS origin pinned in the native build',
				'rebuild with --hub-origin <approved isolated origin> (Debug) and record the pin'
			)
		);
	if (!evidence.environmentOwner?.trim())
		out.push(
			blocked(
				'environmentOwner',
				'no named environment owner',
				'name the owner accountable for this isolated Hub environment'
			)
		);
	if (!evidence.buildRevision?.trim())
		out.push(
			blocked(
				'buildRevision',
				'no native build revision recorded',
				'record the exact native build revision that carries the origin pin'
			)
		);
	return out;
}

function signInBlocker(evidence: HubParityEvidence): HubParityBlocker | null {
	if (!evidence.ownerSignIn?.configured)
		return blocked(
			'ownerSignIn',
			'owner sign-in not configured on the isolated Hub',
			'configure supported Google owner sign-in on the isolated Hub'
		);
	if (!evidence.ownerSignIn.verified)
		return blocked(
			'ownerSignIn',
			'owner sign-in not verified',
			'complete owner sign-in through the supported path and record the verified flag'
		);
	return null;
}

function handoffBlocker(evidence: HubParityEvidence, mode: HubParityMode): HubParityBlocker | null {
	if (mode === 'signed-in-mac' && !evidence.handoff?.macBrowserReturn)
		return blocked(
			'handoffMac',
			'no supported Mac browser-return handoff route',
			'provide the reviewed Mac handoff opener for the isolated preview'
		);
	if (mode === 'signed-in-ios' && !evidence.handoff?.iosSimulatorAdapter)
		return blocked(
			'handoffIos',
			'no script-only iOS simulator owner approval adapter',
			'build the reviewed simulator approval bridge to the signed-in preview browser (see 4h0qfy)'
		);
	return null;
}

function overviewBlocker(evidence: HubParityEvidence): HubParityBlocker | null {
	if (!evidence.overview?.authorized)
		return blocked(
			'overview',
			'tracker overview not authorized for the owner session',
			'authorize the owner session against GET /api/tracker-overview on the isolated Hub'
		);
	if (!evidence.overview.populated)
		return blocked(
			'overview',
			'tracker overview empty',
			'publish a populated tracker overview from the isolated environment and record counts'
		);
	return null;
}

function environmentBlockers(evidence: HubParityEvidence, mode: HubParityMode): HubParityBlocker[] {
	const out: HubParityBlocker[] = [];
	if (!evidence.database?.isolated || !evidence.database?.migrated)
		out.push(
			blocked(
				'database',
				'isolated database missing or not migrated',
				'provision an isolated database and run its migrations'
			)
		);
	for (const item of [
		signInBlocker(evidence),
		handoffBlocker(evidence, mode),
		overviewBlocker(evidence)
	])
		if (item) out.push(item);
	return out;
}

function freshnessBlocker(
	evidence: HubParityEvidence,
	now: number,
	maxAgeMs: number
): HubParityBlocker | null {
	const observed = Date.parse(evidence.observedAt ?? '');
	if (!Number.isFinite(observed))
		return blocked(
			'freshness',
			'evidence observation time missing or unreadable',
			're-observe readiness now'
		);
	if (now - observed > maxAgeMs)
		return blocked(
			'freshness',
			'evidence stale',
			're-observe readiness (owner, pin, database, sign-in, handoff, overview) before launch'
		);
	if (observed - now > 60_000)
		return blocked(
			'freshness',
			'evidence timestamp in the future',
			're-observe readiness with a correct clock'
		);
	return null;
}

/**
 * Whether signed-in parity may launch against the Hub described by `evidence`.
 * Signed-out work always passes. Production origins, fixture replies and auth
 * bypasses are hard blocks, never substitutes for a missing prerequisite.
 */
export function evaluateHubParityGate(
	evidence: HubParityEvidence,
	mode: HubParityMode,
	now = Date.now(),
	maxAgeMs: number = hubParityMaxAgeMs
): HubParityVerdict {
	const checkedAt = new Date(now).toISOString();
	if (mode === 'signed-out') return { mode, ready: true, blockers: [], checkedAt };
	const blockers = [
		...forbiddenBlockers(evidence),
		...pinBlockers(evidence),
		...environmentBlockers(evidence, mode)
	];
	const stale = freshnessBlocker(evidence, now, maxAgeMs);
	if (stale) blockers.push(stale);
	return { mode, ready: blockers.length === 0, blockers, checkedAt };
}

export type {
	HubParityBlocker,
	HubParityEvidence,
	HubParityMode,
	HubParityProbe,
	HubParityVerdict
} from './hub-parity-gate.types';
