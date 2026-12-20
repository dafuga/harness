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
	QuotaTranscriptRoots
} from './readQuotaTranscriptUsage.types';

const providers = ['claude', 'codex', 'gemini'] as const;
const day = 86_400_000;

/** Parse local transcripts into counts only. Raw transcript fields never leave this adapter. */
export async function readQuotaTranscriptUsage(
	roots: QuotaTranscriptRoots,
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	at: number,
	signal?: AbortSignal
): Promise<QuotaUsageReading> {
	const events: QuotaUsageEvent[] = [];
	const sources: Provider[] = [];
	for (const provider of providers) {
		const read = await scanProvider(provider, roots[provider], owners, {
			cutoff: at - day,
			signal,
			events
		});
		if (read) sources.push(provider);
	}
	signal?.throwIfAborted();
	return { at, sources, ...trackerQuotaUsage(events, at) };
}

async function scanProvider(
	provider: Provider,
	roots: readonly string[],
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	scan: { cutoff: number; events: QuotaUsageEvent[]; signal?: AbortSignal }
) {
	let read = false;
	let failed = false;
	for (const root of new Set(roots)) {
		const paths = await quotaTranscriptFiles(root, 0, scan.signal).catch((error) => {
			scan.signal?.throwIfAborted();
			if (!missingQuotaPath(error)) failed = true;
			return undefined;
		});
		if (!paths) continue;
		read = true;
		for (const path of paths) {
			await readQuotaTranscript(
				path,
				scan.cutoff,
				transcriptReader({ provider, path }, owners, scan),
				scan.signal
			).catch((error) => {
				scan.signal?.throwIfAborted();
				if (!missingQuotaPath(error)) failed = true;
			});
		}
	}
	return read && !failed;
}

function transcriptReader(
	{ provider, path }: { provider: Provider; path: string },
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	{ cutoff, events }: { cutoff: number; events: QuotaUsageEvent[] }
) {
	const session = quotaSession(provider, transcriptId(provider, path));
	let owner = owners.get(quotaAttempt(path) ?? '');
	const codex = codexQuotaEvents(session, owner?.model);
	return (line: string) => {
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
