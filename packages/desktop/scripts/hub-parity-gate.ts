// @harness-uid u_hubparitygate2
import { readFileSync } from 'node:fs';
import { canonicalHubOrigin } from './build-main';
import type {
	HubParityBlocker,
	HubParityEvidence,
	HubParityMode,
	HubParityProbe,
	HubParityVerdict
} from './hub-parity-gate.types';

/** The production Hub a Release build pins. Parity evidence naming it is refused. */
export { productionHubOrigin } from './ios-build-options';
import { productionHubOrigin } from './ios-build-options';
export const hubParityMaxAgeMs = 30 * 60_000;

const credentialKey =
	/token|secret|password|passwd|authorization|cookie|credential|verifier|nonce|api[-_]?key/i;

/** Deep key scan: evidence must never carry credential-shaped fields. Values are never echoed. */
export function credentialKeyIn(value: unknown, path = 'evidence'): string | null {
	if (!value || typeof value !== 'object') return null;
	for (const [key, child] of Object.entries(value)) {
		if (credentialKey.test(key)) return `${path}.${key}`;
		const nested = credentialKeyIn(child, `${path}.${key}`);
		if (nested) return nested;
	}
	return null;
}

function blocker(prerequisite: string, reason: string, dependency: string): HubParityBlocker {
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
	const blockers: HubParityBlocker[] = [];
	const blocked = (prerequisite: string, reason: string, dependency: string) =>
		blockers.push(blocker(prerequisite, reason, dependency));
	if (evidence.fixtureReplies)
		blocked(
			'forbidden-substitute',
			'fixture account replies presented as sign-in evidence',
			'use supported owner sign-in on the isolated Hub; fixture replies prove layout only'
		);
	if (evidence.authBypass)
		blocked(
			'forbidden-substitute',
			'auth bypass presented as sign-in evidence',
			'use supported owner sign-in on the isolated Hub'
		);
	if (evidence.origin === productionHubOrigin)
		blocked(
			'forbidden-substitute',
			'production Hub origin named for parity',
			'pin the build to an approved isolated nonproduction HTTPS origin'
		);
	else if (!isolatedParityOrigin(evidence.origin))
		blocked(
			'pinnedOrigin',
			'no canonical isolated HTTPS origin pinned in the native build',
			'rebuild with --hub-origin <approved isolated origin> (Debug) and record the pin'
		);
	if (!evidence.environmentOwner?.trim())
		blocked(
			'environmentOwner',
			'no named environment owner',
			'name the owner accountable for this isolated Hub environment'
		);
	if (!evidence.buildRevision?.trim())
		blocked(
			'buildRevision',
			'no native build revision recorded',
			'record the exact native build revision that carries the origin pin'
		);
	if (!evidence.database?.isolated || !evidence.database?.migrated)
		blocked(
			'database',
			'isolated database missing or not migrated',
			'provision an isolated database and run its migrations'
		);
	if (!evidence.ownerSignIn?.configured)
		blocked(
			'ownerSignIn',
			'owner sign-in not configured on the isolated Hub',
			'configure supported Google owner sign-in on the isolated Hub'
		);
	else if (!evidence.ownerSignIn.verified)
		blocked(
			'ownerSignIn',
			'owner sign-in not verified',
			'complete owner sign-in through the supported path and record the verified flag'
		);
	if (mode === 'signed-in-mac' && !evidence.handoff?.macBrowserReturn)
		blocked(
			'handoffMac',
			'no supported Mac browser-return handoff route',
			'provide the reviewed Mac handoff opener for the isolated preview'
		);
	if (mode === 'signed-in-ios' && !evidence.handoff?.iosSimulatorAdapter)
		blocked(
			'handoffIos',
			'no script-only iOS simulator owner approval adapter',
			'build the reviewed simulator approval bridge to the signed-in preview browser (see 4h0qfy)'
		);
	if (!evidence.overview?.authorized)
		blocked(
			'overview',
			'tracker overview not authorized for the owner session',
			'authorize the owner session against GET /api/tracker-overview on the isolated Hub'
		);
	else if (!evidence.overview.populated)
		blocked(
			'overview',
			'tracker overview empty',
			'publish a populated tracker overview from the isolated environment and record counts'
		);
	const observed = Date.parse(evidence.observedAt ?? '');
	if (!Number.isFinite(observed))
		blocked(
			'freshness',
			'evidence observation time missing or unreadable',
			're-observe readiness now'
		);
	else if (now - observed > maxAgeMs)
		blocked(
			'freshness',
			'evidence stale',
			're-observe readiness (owner, pin, database, sign-in, handoff, overview) before launch'
		);
	else if (observed - now > 60_000)
		blocked(
			'freshness',
			'evidence timestamp in the future',
			're-observe readiness with a correct clock'
		);
	return { mode, ready: blockers.length === 0, blockers, checkedAt };
}

/**
 * Unauthenticated probe: records only whether sign-in is configured and the
 * status an unauthenticated overview read gets. Bodies are never returned.
 */
export async function probeHubOrigin(
	origin: string,
	fetchFn: typeof fetch = fetch
): Promise<HubParityProbe> {
	const status = await fetchFn(`${origin}/api/auth/status`, { redirect: 'error' });
	let configured = false;
	if (status.ok) {
		const body: unknown = await status.json().catch(() => null);
		configured =
			typeof body === 'object' &&
			body !== null &&
			(body as { configured?: unknown }).configured === true;
	}
	const overview = await fetchFn(`${origin}/api/tracker-overview`, { redirect: 'error' });
	return { configured, overviewUnauthStatus: overview.status };
}

/** Shape-checks parsed evidence JSON; on failure names the field path, never a value. */
export function parseHubParityEvidence(
	raw: unknown
): { evidence: HubParityEvidence } | { error: string } {
	const credential = credentialKeyIn(raw);
	if (credential) return { error: `evidence carries a credential-shaped field at ${credential}` };
	if (!raw || typeof raw !== 'object' || Array.isArray(raw))
		return { error: 'evidence must be a JSON object' };
	const value = raw as Record<string, unknown>;
	const text = (key: string) => (typeof value[key] === 'string' ? (value[key] as string) : '');
	const flags = (key: string) => {
		const child = value[key];
		return child && typeof child === 'object' && !Array.isArray(child)
			? (child as Record<string, unknown>)
			: {};
	};
	const bool = (record: Record<string, unknown>, key: string) => record[key] === true;
	return {
		evidence: {
			observedAt: text('observedAt'),
			environmentOwner: text('environmentOwner'),
			origin: text('origin'),
			buildRevision: text('buildRevision'),
			database: {
				isolated: bool(flags('database'), 'isolated'),
				migrated: bool(flags('database'), 'migrated')
			},
			ownerSignIn: {
				configured: bool(flags('ownerSignIn'), 'configured'),
				verified: bool(flags('ownerSignIn'), 'verified')
			},
			handoff: {
				macBrowserReturn: bool(flags('handoff'), 'macBrowserReturn'),
				iosSimulatorAdapter: bool(flags('handoff'), 'iosSimulatorAdapter')
			},
			overview: {
				authorized: bool(flags('overview'), 'authorized'),
				populated: bool(flags('overview'), 'populated')
			},
			gatedItemIds: Array.isArray(value.gatedItemIds)
				? value.gatedItemIds.filter((item): item is string => typeof item === 'string')
				: undefined,
			fixtureReplies: value.fixtureReplies === true ? true : undefined,
			authBypass: value.authBypass === true ? true : undefined
		}
	};
}

const modes: HubParityMode[] = ['signed-out', 'signed-in-mac', 'signed-in-ios'];

function option(args: string[], name: string): string | undefined {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : undefined;
}

async function main(): Promise<number> {
	const args = process.argv.slice(2);
	const mode = option(args, '--mode') as HubParityMode | undefined;
	if (!mode || !modes.includes(mode)) {
		console.error(
			'usage: hub-parity-gate --mode signed-out|signed-in-mac|signed-in-ios [--evidence file] [--origin url] [--now iso] [--max-age-minutes n] [--json]'
		);
		return 1;
	}
	let evidence: HubParityEvidence;
	const file = option(args, '--evidence');
	const originArg = option(args, '--origin');
	if (file) {
		let raw: unknown;
		try {
			raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
		} catch {
			console.error(`cannot read evidence file ${file}`);
			return 1;
		}
		const parsed = parseHubParityEvidence(raw);
		if ('error' in parsed) {
			console.error(parsed.error);
			return 1;
		}
		evidence = parsed.evidence;
	} else if (originArg) {
		evidence = {
			observedAt: new Date().toISOString(),
			environmentOwner: '',
			origin: originArg,
			buildRevision: '',
			database: { isolated: false, migrated: false },
			ownerSignIn: { configured: false, verified: false },
			handoff: { macBrowserReturn: false, iosSimulatorAdapter: false },
			overview: { authorized: false, populated: false }
		};
	} else if (mode === 'signed-out') {
		evidence = {
			observedAt: new Date().toISOString(),
			environmentOwner: '',
			origin: '',
			buildRevision: '',
			database: { isolated: false, migrated: false },
			ownerSignIn: { configured: false, verified: false },
			handoff: { macBrowserReturn: false, iosSimulatorAdapter: false },
			overview: { authorized: false, populated: false }
		};
	} else {
		console.error(
			'--evidence is required for signed-in modes (or --origin for a probe-only blockers report)'
		);
		return 1;
	}
	let probe: HubParityProbe | undefined;
	const probeOrigin = originArg;
	if (probeOrigin) {
		if (!isolatedParityOrigin(probeOrigin)) {
			console.error('probe origin must be a canonical isolated HTTPS origin');
			return 1;
		}
		probe = await probeHubOrigin(probeOrigin);
		evidence = {
			...evidence,
			origin: probeOrigin,
			ownerSignIn: { ...evidence.ownerSignIn, configured: probe.configured }
		};
	}
	const nowText = option(args, '--now');
	const now = nowText ? Date.parse(nowText) : Date.now();
	if (!Number.isFinite(now)) {
		console.error('--now must be an ISO timestamp');
		return 1;
	}
	const maxAgeMinutes = Number(option(args, '--max-age-minutes') ?? '30');
	const verdict = evaluateHubParityGate(
		evidence,
		mode,
		now,
		Number.isFinite(maxAgeMinutes) ? maxAgeMinutes * 60_000 : hubParityMaxAgeMs
	);
	if (args.includes('--json')) {
		console.log(JSON.stringify({ ...verdict, probe }, null, '\t'));
	} else if (verdict.ready) {
		console.log(`READY ${mode}: Hub parity gate passed at ${verdict.checkedAt}`);
	} else {
		for (const item of verdict.blockers)
			console.log(
				`BLOCKED ${mode} ${item.prerequisite}: ${item.reason} (dependency: ${item.dependency})`
			);
	}
	return verdict.ready ? 0 : 2;
}

if (import.meta.main) {
	void main().then(
		(code) => process.exit(code),
		(error: unknown) => {
			console.error(error instanceof Error ? error.message : error);
			process.exit(1);
		}
	);
}

export type {
	HubParityBlocker,
	HubParityEvidence,
	HubParityMode,
	HubParityProbe,
	HubParityVerdict
} from './hub-parity-gate.types';
