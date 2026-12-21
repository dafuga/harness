// @harness-uid u_srmhlkz2lx
import type { FactoryGroupKind, FactorySide } from '../FactoryReferenceCheckValidator.types';

export const KNOWN_PLATFORM_IDS = ['web', 'ios', 'android', 'desktop'] as const;

const PLANNED_PATTERN =
	/\b(?:planned|not\s+in\s+repo(?:\s+yet)?|not\s+built(?:\s+yet)?|tbd|todo)\b/i;

const FACTORY_NAME_PATTERN = /\b([A-Z][A-Za-z0-9]*Factory)\b/g;

const API_RELAY_PATTERN = /\b((?:GET|POST|PUT|PATCH|DELETE)\s+\/api\/[^\s.,;)]+)/i;

const PLATFORM_ALIASES: Record<string, string> = {
	web: 'web',
	browser: 'web',
	ios: 'ios',
	iphone: 'ios',
	ipad: 'ios',
	android: 'android',
	desktop: 'desktop',
	mac: 'desktop',
	macos: 'desktop',
	electron: 'desktop'
};

/** @pure Returns true when a label or metadata text marks a factory as planned / not in repo yet. */
export function detectPlannedMarker(
	text?: string,
	flag?: unknown,
	status?: unknown
): string | undefined {
	if (flag === true) return 'marked planned';
	if (typeof status === 'string' && PLANNED_PATTERN.test(status)) return status.trim();
	if (typeof text === 'string' && PLANNED_PATTERN.test(text)) {
		const match = text.match(
			/planned(?:\s*\/\s*not\s+in\s+repo(?:\s+yet)?)?|not\s+in\s+repo(?:\s+yet)?/i
		);
		return match?.[0] ?? 'marked planned';
	}
	return undefined;
}

/** @pure Extracts distinct PascalCase *Factory identifiers from arbitrary text. */
export function extractFactoryNames(text: string): string[] {
	const found = new Set<string>();
	for (const match of text.matchAll(FACTORY_NAME_PATTERN)) {
		if (match[1]) found.add(match[1]);
	}
	return [...found];
}

/** @pure Extracts an API route relay pattern like "POST /api/protected-browser" from summary text. */
export function extractApiRelayRoute(summary: string): string | undefined {
	const match = summary.match(API_RELAY_PATTERN);
	return match?.[1];
}

/** @pure Maps a heading/group key to side, group kind, and optional normalized platform id. */
export function classifyFactoryGroup(label: string): {
	side: FactorySide;
	group: FactoryGroupKind;
	platform?: string;
} {
	const lower = label.trim().toLowerCase();
	if (/\b(?:server|cloudflare|worker|backend|api)\b/.test(lower)) {
		return { side: 'server', group: 'server' };
	}
	for (const [alias, canonical] of Object.entries(PLATFORM_ALIASES)) {
		if (new RegExp(`\\b${alias}\\b`).test(lower)) {
			return { side: 'client', group: 'platform', platform: canonical };
		}
	}
	if (/\bshared\b/.test(lower)) return { side: 'shared', group: 'shared' };
	return { side: 'client', group: 'shared' };
}

/** @pure Normalizes a page name or route key so HomePage, HubHomePage, and home all match. */
export function normalizePageKey(raw: string): string {
	const trimmed = raw.trim().toLowerCase();
	const stripped = trimmed
		.replace(/\.svelte$/, '')
		.replace(/\.html$/, '')
		.replace(/^hub[.-]/, '')
		.replace(/^hub(?=[a-z])/, '')
		.replace(/page$/, '')
		.replace(/desktop$|phone$|tablet$|mac$/, '')
		.replace(/[^a-z0-9]/g, '');
	if (stripped === 'scheduled' || stripped === 'schedules') return 'reminders';
	if (stripped === 'signin') return 'signin';
	if (stripped === 'hubroot') return 'home';
	return stripped;
}

/** @pure Derives canonical side from step placement strings and optional API relay route. */
export function deriveFactorySide(
	placements: string[],
	relaysApiRoute?: string
): 'client' | 'server' | 'mixed' | 'unknown' {
	const hasServer = placements.some((p) => p === 'server' || p.startsWith('host:'));
	const hasClient = placements.some((p) => p === 'client' || p === 'browser');
	if (relaysApiRoute && !hasClient) return 'server';
	if (hasServer && hasClient) return 'mixed';
	if (hasServer) return 'server';
	if (hasClient) return 'client';
	if (relaysApiRoute) return 'server';
	return 'unknown';
}

/** @pure Normalizes identifier lists for case-insensitive matching against declared contracts. */
export function normalizePortName(raw: string): string {
	return raw
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');
}

/** @pure Converts a string or string-array field into clean trimmed strings. */
export function toStringList(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value
		.map((item) => {
			if (typeof item === 'string') return item.trim();
			if (item && typeof item === 'object' && 'name' in item && typeof item.name === 'string') {
				return item.name.trim();
			}
			return '';
		})
		.filter(Boolean);
}

/** @pure True when a value is a non-null plain object record. */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
