// @harness-uid u_vwgjff4vv5
import { basename, dirname } from 'node:path';
import { trackerQuotaUsage } from '../../../utils/projects-sessions/trackerQuotaUsage';
import type {
	QuotaUsageEvent,
	QuotaUsageReading
} from '../../../utils/projects-sessions/trackerQuotaUsage.types';
import { claudeQuotaEvent } from './claudeQuotaEvent';
import { codexQuotaEvents } from './codexQuotaEvent';
import { geminiQuotaEvent } from './geminiQuotaEvent';
import {
	missingQuotaPath,
	quotaTranscriptFiles,
	readQuotaTranscript
} from './quotaTranscriptFiles';
import { quotaAttempt, quotaLine, quotaObject, quotaSession } from './quotaTranscriptFields';
import type { QuotaJsonRow } from './quotaTranscriptFields.types';
import type {
	QuotaAttemptOwner,
	QuotaProvider as Provider,
	QuotaTranscriptCache,
	QuotaTranscriptCacheEntry,
	QuotaTranscriptRoots
} from './readQuotaTranscriptUsage.types';

const providers = ['claude', 'codex', 'gemini'] as const;
const day = 86_400_000;

export function createQuotaTranscriptCache(): QuotaTranscriptCache {
	return { files: new Map() };
}

type QuotaScanOptions = AbortSignal | { signal?: AbortSignal; cache?: QuotaTranscriptCache };

function resolveScanOptions(options?: QuotaScanOptions) {
	if (!options) return {};
	return options instanceof AbortSignal ? { signal: options } : options;
}

/** Parse local transcripts into counts only. Raw transcript fields never leave this adapter. */
export async function readQuotaTranscriptUsage(
	roots: QuotaTranscriptRoots,
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	at: number,
	options?: QuotaScanOptions
): Promise<QuotaUsageReading> {
	const { signal, cache } = resolveScanOptions(options);
	const events: QuotaUsageEvent[] = [];
	const sources: Provider[] = [];
	const seen = new Set<string>();
	for (const provider of providers) {
		const read = await scanProvider(provider, roots[provider], owners, {
			cutoff: at - day,
			signal,
			events,
			cache,
			seen
		});
		if (read) sources.push(provider);
	}
	signal?.throwIfAborted();
	pruneMissingCacheEntries(cache, seen);
	return { at, sources, ...trackerQuotaUsage(events, at) };
}

function pruneMissingCacheEntries(cache: QuotaTranscriptCache | undefined, seen: Set<string>) {
	if (!cache) return;
	for (const key of cache.files.keys()) {
		if (!seen.has(key)) cache.files.delete(key);
	}
}

async function scanProvider(
	provider: Provider,
	roots: readonly string[],
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	scan: {
		cutoff: number;
		events: QuotaUsageEvent[];
		signal?: AbortSignal;
		cache?: QuotaTranscriptCache;
		seen: Set<string>;
	}
) {
	let read = false;
	let failed = false;
	for (const root of new Set(roots)) {
		const paths = await quotaTranscriptFiles(root, 0, scan.signal, scan.cutoff).catch((error) => {
			scan.signal?.throwIfAborted();
			if (!missingQuotaPath(error)) failed = true;
			return undefined;
		});
		if (!paths) continue;
		read = true;
		for (const path of paths) {
			scan.seen.add(path);
			await scanFile(provider, path, owners, scan).catch((error) => {
				scan.signal?.throwIfAborted();
				if (!missingQuotaPath(error)) failed = true;
			});
		}
	}
	return read && !failed;
}

function mergeEvents(
	cutoff: number,
	nextEvents: QuotaUsageEvent[],
	cached?: QuotaTranscriptCacheEntry,
	reset = true
) {
	if (reset || !cached) return nextEvents;
	return [...cached.events.filter((event) => event.at > cutoff), ...nextEvents];
}

async function scanFile(
	provider: Provider,
	path: string,
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	scan: {
		cutoff: number;
		events: QuotaUsageEvent[];
		signal?: AbortSignal;
		cache?: QuotaTranscriptCache;
	}
) {
	const cached = scan.cache?.files.get(path);
	const nextEvents: QuotaUsageEvent[] = [];
	const reader = transcriptReader({ provider, path }, owners, {
		cutoff: scan.cutoff,
		events: nextEvents,
		cached
	});
	const result = await readQuotaTranscript(
		path,
		{ cutoff: scan.cutoff, cached, signal: scan.signal },
		reader.receive
	);
	if (result.status === 'stale') {
		scan.cache?.files.delete(path);
		return;
	}
	if (result.status === 'unchanged' && cached) {
		cached.events = cached.events.filter((event) => event.at > scan.cutoff);
		scan.events.push(...cached.events);
		return;
	}
	if (result.status !== 'read') return;
	const merged = mergeEvents(scan.cutoff, nextEvents, cached, result.reset);
	scan.events.push(...merged);
	scan.cache?.files.set(path, {
		stamp: result.stamp,
		offset: result.offset,
		partial: result.partial,
		owner: reader.owner(),
		codex: provider === 'codex' ? reader.codexState() : undefined,
		events: merged
	});
}

function transcriptReader(
	{ provider, path }: { provider: Provider; path: string },
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	{
		cutoff,
		events,
		cached
	}: { cutoff: number; events: QuotaUsageEvent[]; cached?: QuotaTranscriptCacheEntry }
) {
	const session = quotaSession(provider, transcriptId(provider, path));
	let owner = cached?.owner ?? owners.get(quotaAttempt(path) ?? '');
	const codex = codexQuotaEvents(session, owner?.model, cached?.codex);
	const receive = (line: string) => {
		if (!relevantLine(provider, line)) return;
		const row = quotaLine(line);
		owner ??= transcriptOwner(row, owners);
		if (row.type === 'session_meta') {
			codex.resetSegment(owner?.model);
			return;
		}
		const event = readEvent(provider, row, session, codex);
		if (event && event.at > cutoff) events.push({ ...event, itemId: owner?.itemId });
	};
	return { receive, owner: () => owner, codexState: () => codex.state() };
}

function transcriptOwner(row: QuotaJsonRow, owners: ReadonlyMap<string, QuotaAttemptOwner>) {
	const { cwd } = quotaObject(row.payload);
	const hint = row.type === 'USER_INPUT' ? row.content : (row.cwd ?? cwd);
	return owners.get(quotaAttempt(hint) ?? '');
}

function transcriptId(provider: Provider, path: string) {
	const name = basename(path, '.jsonl');
	if (provider === 'claude' && basename(dirname(path)) === 'subagents')
		return basename(dirname(dirname(path)));
	if (provider === 'gemini' && name === 'transcript')
		return basename(dirname(dirname(dirname(path))));
	if (provider === 'codex')
		return /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.exec(name)?.[0] ?? name;
	return name;
}

function relevantLine(provider: Provider, line: string) {
	if (provider === 'claude') return line.includes('"usage"');
	if (provider === 'gemini')
		return (
			line.includes('"tokens"') ||
			line.includes('"PLANNER_RESPONSE"') ||
			line.includes('"USER_INPUT"')
		);
	return /"(session_meta|turn_context|token_count)"/.test(line);
}

function readEvent(
	provider: Provider,
	row: QuotaJsonRow,
	session: string,
	codex: ReturnType<typeof codexQuotaEvents>
) {
	if (provider === 'claude') return claudeQuotaEvent(row, session);
	if (provider === 'gemini') return geminiQuotaEvent(row, session);
	return codex.read(row);
}
