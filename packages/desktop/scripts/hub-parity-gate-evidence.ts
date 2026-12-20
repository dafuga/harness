// @harness-uid u_hubparityev1
import type { HubParityEvidence, HubParityProbe } from './hub-parity-gate.types';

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

function flagsOf(value: Record<string, unknown>, key: string): Record<string, unknown> {
	const child = value[key];
	return child && typeof child === 'object' && !Array.isArray(child)
		? (child as Record<string, unknown>)
		: {};
}

function bool(record: Record<string, unknown>, key: string): boolean {
	return record[key] === true;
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
	const database = flagsOf(value, 'database');
	const ownerSignIn = flagsOf(value, 'ownerSignIn');
	const handoff = flagsOf(value, 'handoff');
	const overview = flagsOf(value, 'overview');
	return {
		evidence: {
			observedAt: text('observedAt'),
			environmentOwner: text('environmentOwner'),
			origin: text('origin'),
			buildRevision: text('buildRevision'),
			database: { isolated: bool(database, 'isolated'), migrated: bool(database, 'migrated') },
			ownerSignIn: {
				configured: bool(ownerSignIn, 'configured'),
				verified: bool(ownerSignIn, 'verified')
			},
			handoff: {
				macBrowserReturn: bool(handoff, 'macBrowserReturn'),
				iosSimulatorAdapter: bool(handoff, 'iosSimulatorAdapter')
			},
			overview: {
				authorized: bool(overview, 'authorized'),
				populated: bool(overview, 'populated')
			},
			gatedItemIds: Array.isArray(value.gatedItemIds)
				? value.gatedItemIds.filter((item): item is string => typeof item === 'string')
				: undefined,
			fixtureReplies: value.fixtureReplies === true ? true : undefined,
			authBypass: value.authBypass === true ? true : undefined
		}
	};
}
