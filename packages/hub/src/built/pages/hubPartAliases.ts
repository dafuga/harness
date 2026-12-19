import { HUB_PART_ALIASES } from './hubPartAliases.data';
import type {
	HubPartAliasEntry,
	HubPartCanonicalResolution,
	HubPartKind,
	HubPartLookupResult
} from './hubPartAliases.types';

function normalizeKey(input: string): string {
	return input
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '');
}

function singularizeKey(key: string): string {
	if (key.length > 4 && key.endsWith('ies')) return `${key.slice(0, -3)}y`;
	if (key.length > 4 && key.endsWith('s') && !key.endsWith('ss')) return key.slice(0, -1);
	return key;
}

function factoryStem(canonical: string): string | null {
	if (canonical.endsWith('ServerFactory')) return canonical.slice(0, -'ServerFactory'.length);
	if (canonical.endsWith('Factory')) return canonical.slice(0, -'Factory'.length);
	return null;
}

function entryLabels(entry: HubPartAliasEntry): string[] {
	const labels = [entry.plainName];
	if (entry.kind === 'factory') {
		const stem = factoryStem(entry.canonical);
		if (stem) labels.push(stem);
	}
	return labels;
}

function isAppServerAmbiguous(entries: readonly HubPartAliasEntry[]): boolean {
	let hasApp = false;
	let hasServer = false;
	for (const entry of entries) {
		if (entry.side === 'App') hasApp = true;
		if (entry.side === 'Server') hasServer = true;
	}
	return hasApp && hasServer;
}

function collectByField(
	entries: readonly HubPartAliasEntry[],
	target: string,
	mode: 'canonical' | 'was' | 'label',
	pluralize: boolean
): HubPartAliasEntry[] {
	const keyOf = (s: string) => (pluralize ? singularizeKey(normalizeKey(s)) : normalizeKey(s));
	const expected = keyOf(target);
	if (!expected) return [];
	return entries.filter((entry) => {
		if (mode === 'canonical') return keyOf(entry.canonical) === expected;
		if (mode === 'was') return entry.was.some((w) => keyOf(w) === expected);
		return entryLabels(entry).some((label) => keyOf(label) === expected);
	});
}

function toCanonicalResult(
	query: string,
	matches: readonly HubPartAliasEntry[],
	matchedBy: 'canonical' | 'alias'
): HubPartCanonicalResolution {
	if (matches.length === 1) return { status: 'resolved', entry: matches[0], matchedBy };
	const reason = isAppServerAmbiguous(matches) ? 'app-server-ambiguity' : 'multiple-matches';
	const candidates = matches.map((entry) => entry.canonical).sort((a, b) => a.localeCompare(b));
	return { status: 'ambiguous', query, reason, candidates };
}

/** Resolve a Hub part name or alias to its canonical entry without guessing across App and Server. */
export function resolveCanonicalHubPart(
	kind: HubPartKind,
	query: string
): HubPartCanonicalResolution {
	const trimmed = query.trim();
	if (!trimmed) return { status: 'not-found', query };
	const entries = HUB_PART_ALIASES.filter((entry) => entry.kind === kind);
	const tiers: readonly ['canonical' | 'was' | 'label', boolean][] = [
		['canonical', false],
		['was', false],
		['label', false],
		['canonical', true],
		['was', true],
		['label', true]
	];
	for (const [mode, pluralize] of tiers) {
		const matches = collectByField(entries, trimmed, mode, pluralize);
		if (matches.length > 0) {
			return toCanonicalResult(trimmed, matches, mode === 'canonical' ? 'canonical' : 'alias');
		}
	}
	return { status: 'not-found', query: trimmed };
}

/** Return the canonical plain name for a registered Hub part name, or null if not mapped. */
export function findCanonicalHubPartName(kind: HubPartKind, name: string): string | null {
	const result = resolveCanonicalHubPart(kind, name);
	return result.status === 'resolved' ? result.entry.canonical : null;
}

function matchRegistered<T extends { name: string }>(
	parts: readonly T[],
	query: string,
	pluralize: boolean
): T[] {
	const keyOf = (s: string) => (pluralize ? singularizeKey(normalizeKey(s)) : normalizeKey(s));
	const expected = keyOf(query);
	if (!expected) return [];
	return parts.filter((part) => keyOf(part.name) === expected);
}

function resolveEntryAgainstLive<T extends { name: string }>(
	parts: readonly T[],
	entry: HubPartAliasEntry,
	query: string,
	matchedBy: 'canonical' | 'alias'
): HubPartLookupResult<T> {
	const direct = matchRegistered(parts, entry.canonical, false);
	if (direct.length === 1) {
		return {
			status: 'resolved',
			part: direct[0],
			registeredId: direct[0].name,
			canonicalName: entry.canonical,
			matchedBy
		};
	}
	const wasKeys = new Set(entry.was.map(normalizeKey));
	const legacyMatches = parts.filter((part) => wasKeys.has(normalizeKey(part.name)));
	if (legacyMatches.length === 1) {
		return {
			status: 'resolved',
			part: legacyMatches[0],
			registeredId: legacyMatches[0].name,
			canonicalName: entry.canonical,
			matchedBy
		};
	}
	if (legacyMatches.length > 1) {
		const candidates = legacyMatches.map((p) => p.name).sort((a, b) => a.localeCompare(b));
		return { status: 'ambiguous', query, reason: 'multiple-matches', candidates };
	}
	return { status: 'not-found', query };
}

function resolveMatches<T extends { name: string }>(
	matches: readonly T[],
	kind: HubPartKind,
	query: string,
	matchedBy: 'registered' | 'alias'
): HubPartLookupResult<T> | null {
	if (matches.length === 0) return null;
	if (matches.length === 1) {
		const part = matches[0];
		return {
			status: 'resolved',
			part,
			registeredId: part.name,
			canonicalName: findCanonicalHubPartName(kind, part.name) ?? part.name,
			matchedBy
		};
	}
	const candidates = matches.map((p) => p.name).sort((a, b) => a.localeCompare(b));
	return { status: 'ambiguous', query, reason: 'multiple-matches', candidates };
}

/**
 * Look up a live registered Hub part by registered ID, plain name, or legacy alias.
 * Canonical registered IDs keep precedence; ambiguous App/Server or multi-target names are refused.
 */
export function resolveHubPart<T extends { name: string }>(
	parts: readonly T[],
	kind: HubPartKind,
	query: string
): HubPartLookupResult<T> {
	const trimmed = query.trim();
	if (!trimmed) return { status: 'not-found', query };

	const exact = parts.find((part) => part.name === trimmed);
	if (exact) return resolveMatches([exact], kind, trimmed, 'registered')!;

	const normalized = resolveMatches(
		matchRegistered(parts, trimmed, false),
		kind,
		trimmed,
		'registered'
	);
	if (normalized) return normalized;

	const canonical = resolveCanonicalHubPart(kind, trimmed);
	if (canonical.status === 'ambiguous') return canonical;
	if (canonical.status === 'resolved') {
		return resolveEntryAgainstLive(parts, canonical.entry, trimmed, canonical.matchedBy);
	}

	return (
		resolveMatches(matchRegistered(parts, trimmed, true), kind, trimmed, 'alias') ?? {
			status: 'not-found',
			query: trimmed
		}
	);
}
