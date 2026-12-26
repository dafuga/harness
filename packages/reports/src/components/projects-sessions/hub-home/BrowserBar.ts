import type {
	AppEnvironmentHealth,
	AppEnvironmentItem,
	AppEnvironmentState,
	AppUrlRejectionReason,
	SanitizedAppUrl
} from './BrowserBar.types';

const REJECTION_MESSAGES: Record<AppUrlRejectionReason, string> = {
	missing: 'Address unavailable.',
	invalid: 'Address is invalid and cannot be opened.',
	insecure: 'Blocked: only HTTPS addresses can open.',
	credentials: 'Blocked: address cannot contain embedded credentials.',
	'host-blocked': 'Blocked: host is not allowed for this project.'
};

const STATE_BADGE: Record<AppEnvironmentState, { state: string; label: string }> = {
	ready: { state: 'ready', label: 'Ready' },
	asleep: { state: 'paused', label: 'Asleep' },
	'not-live': { state: 'error', label: 'Not live' },
	'secure-browser': { state: 'waiting', label: 'Secure browser' }
};

const HEALTH_BADGE: Partial<Record<AppEnvironmentHealth, { state: string; label: string }>> = {
	healthy: { state: 'ready', label: 'Healthy' },
	degraded: { state: 'waiting', label: 'Degraded' },
	unhealthy: { state: 'error', label: 'Unhealthy' }
};

function isHostAllowed(host: string, allowedHosts?: readonly string[]): boolean {
	if (!allowedHosts || allowedHosts.length === 0) return true;
	return allowedHosts.some((entry) => entry.trim().toLowerCase() === host);
}

function formatDisplayUrl(parsed: URL): string {
	const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
	return `${parsed.origin}${path}`;
}

export function sanitizeAppUrl(raw: unknown, allowedHosts?: readonly string[]): SanitizedAppUrl {
	const trimmed = typeof raw === 'string' ? raw.trim() : '';
	if (!trimmed) return { ok: false, reason: 'missing' };
	if (/\s/.test(trimmed) || !URL.canParse(trimmed)) return { ok: false, reason: 'invalid' };
	const parsed = new URL(trimmed);
	if (parsed.protocol !== 'https:') return { ok: false, reason: 'insecure' };
	if (parsed.username || parsed.password) return { ok: false, reason: 'credentials' };
	const host = parsed.hostname.toLowerCase();
	if (!isHostAllowed(host, allowedHosts)) return { ok: false, reason: 'host-blocked' };
	return {
		ok: true,
		origin: parsed.origin,
		href: parsed.toString(),
		display: formatDisplayUrl(parsed),
		host
	};
}

export function describeUrlRejection(reason: AppUrlRejectionReason): string {
	return REJECTION_MESSAGES[reason];
}

const UNKNOWN_BADGE = { state: 'unknown', label: 'Unknown' };

export function environmentBadge(env: AppEnvironmentItem): { state: string; label: string } {
	if (env.state !== 'ready') return STATE_BADGE[env.state] ?? UNKNOWN_BADGE;
	return (env.health && HEALTH_BADGE[env.health]) || STATE_BADGE.ready;
}

export function commentCountForEnvironment(
	env: AppEnvironmentItem,
	openCommentsByEnvironment?: Readonly<Record<string, number>>
): number {
	const mapped = openCommentsByEnvironment?.[env.id];
	const raw = typeof mapped === 'number' ? mapped : env.openComments;
	return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}
