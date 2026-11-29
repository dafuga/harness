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
import type { QuotaAttemptOwner, QuotaTranscriptRoots } from './readQuotaTranscriptUsage.types';

type Provider = keyof QuotaTranscriptRoots;
const providers = ['claude', 'codex', 'gemini'] as const;
const day = 86_400_000;

/** Parse local transcripts into counts only. Raw transcript fields never leave this adapter. */
export async function readQuotaTranscriptUsage(
	roots: QuotaTranscriptRoots,
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	at: number
): Promise<QuotaUsageReading> {
	const events: QuotaUsageEvent[] = [];
	const sources: Provider[] = [];
	for (const provider of providers) {
		const read = await scanProvider(provider, roots[provider], owners, {
			cutoff: at - day,
			events
		});
		if (read) sources.push(provider);
	}
	return { at, sources, ...trackerQuotaUsage(events, at) };
}

async function scanProvider(
	provider: Provider,
	roots: readonly string[],
	owners: ReadonlyMap<string, QuotaAttemptOwner>,
	scan: { cutoff: number; events: QuotaUsageEvent[] }
) {
	let read = false;
	let failed = false;
	for (const root of new Set(roots)) {
		const paths = await quotaTranscriptFiles(root).catch((error) => {
			if (!missingQuotaPath(error)) failed = true;
			return undefined;
		});
		if (!paths) continue;
		read = true;
		for (const path of paths) {
			await readQuotaTranscript(
				path,
				scan.cutoff,
				transcriptReader({ provider, path }, owners, scan)
			).catch((error) => {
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
	let codex = codexQuotaEvents(session, owner?.model);
	return (line: string) => {
		if (!relevantLine(provider, line)) return;
		const row = quotaLine(line);
		owner ??= transcriptOwner(row, owners);
		if (row.type === 'session_meta') {
			codex = codexQuotaEvents(session, owner?.model);
			return;
		}
		const event = readEvent(provider, row, session, codex);
		if (event && event.at > cutoff) events.push({ ...event, itemId: owner?.itemId });
	};
}

function transcriptOwner(
	row: Record<string, unknown>,
	owners: ReadonlyMap<string, QuotaAttemptOwner>
) {
	const { cwd } = quotaObject(row.payload);
	return owners.get(quotaAttempt(row.cwd ?? cwd) ?? '');
}

function transcriptId(provider: Provider, path: string) {
	const name = basename(path, '.jsonl');
	if (provider === 'claude' && basename(dirname(path)) === 'subagents')
		return basename(dirname(dirname(path)));
	if (provider === 'codex')
		return /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.exec(name)?.[0] ?? name;
	return name;
}

function relevantLine(provider: Provider, line: string) {
	if (provider === 'claude') return line.includes('"usage"');
	if (provider === 'gemini') return line.includes('"tokens"');
	return /"(session_meta|turn_context|token_count)"/.test(line);
}

function readEvent(
	provider: Provider,
	row: Record<string, unknown>,
	session: string,
	codex: ReturnType<typeof codexQuotaEvents>
) {
	if (provider === 'claude') return claudeQuotaEvent(row, session);
	if (provider === 'gemini') return geminiQuotaEvent(row, session);
	return codex(row);
}
