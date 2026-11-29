// @harness-uid u_3kiwklf7uo
import { cosTranscriptLimit } from '../../../utils/projects-sessions/cosTranscript';
import type {
	CosTranscriptEntry,
	CosTranscriptSnapshot
} from '../../../utils/projects-sessions/cosTranscript.types';
import type { CosTranscriptSource } from './trackerCosTranscript.types';

const archivedLimit = 64;
const payloadLimit = 160_000;

/** One reader owns the observed conversation across process or session changes. */
export function trackerCosTranscript(source: CosTranscriptSource) {
	let active: string | undefined;
	let current: CosTranscriptEntry[] = [];
	let history: CosTranscriptEntry[] = [];
	let flight: Promise<CosTranscriptSnapshot> | undefined;

	async function read() {
		const session = await source.session(AbortSignal.timeout(2500)).catch(() => undefined);
		if (session) {
			const next = await source.read(session);
			if (active && active !== session.id) {
				history = [...history, ...current, resetRow(session.id, next)].slice(-archivedLimit);
				current = [];
			}
			active = session.id;
			if (next) current = mergeEntries(current, next);
		}
		const entries = boundedEntries(history, current);
		return { connected: Boolean(session), entries };
	}

	return () => (flight ??= read().finally(() => (flight = undefined)));
}

function resetRow(sessionId: string, next: CosTranscriptEntry[] | undefined): CosTranscriptEntry {
	return {
		id: `reset-${sessionId}`,
		at: next?.[0]?.at ?? new Date().toISOString(),
		kind: 'reset',
		text: 'Chief of Staff started a new session'
	};
}

function mergeEntries(previous: CosTranscriptEntry[], next: CosTranscriptEntry[]) {
	return [...new Map([...previous, ...next].map((entry) => [entry.id, entry])).values()].slice(
		-cosTranscriptLimit
	);
}

/** Reserve space for older history when the active session grows past the wire budget. */
function boundedEntries(history: CosTranscriptEntry[], current: CosTranscriptEntry[]) {
	const archived = newestWithin(history, payloadLimit / 3);
	const recent = newestWithin(
		current.slice(-(cosTranscriptLimit - archived.length)),
		(payloadLimit * 2) / 3
	);
	return [...archived, ...recent];
}

function newestWithin(entries: CosTranscriptEntry[], space: number) {
	const kept = [];
	for (const entry of [...entries].reverse()) {
		space -= Buffer.byteLength(JSON.stringify(entry));
		if (space < 0) break;
		kept.push(entry);
	}
	return kept.reverse();
}
