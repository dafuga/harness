import { hubFail } from '../../utils/development-tooling/hubJson';
import {
	MAX_ETAG_RETRIES,
	SHA256_HEX,
	extractMetadataHashes,
	putConditional,
	readJson,
	validMetadata
} from './prototypeBundleStorage';
import type {
	HistoryScope,
	PrototypeCurrentManifest,
	PrototypeRevisionEntry,
	StoredPrototypeComment,
	StoredPrototypeComments,
	StoredPrototypeHistory,
	StoredPrototypeHistoryEntry,
	VersionedJson
} from './PrototypeBundleRepository.types';

const MAX_LIST_PAGES = 10;
const MAX_LIST_SCAN = 200;

function validHistoryRows(stored: VersionedJson<StoredPrototypeHistory> | null) {
	const raw = Array.isArray(stored?.value?.revisions) ? stored.value.revisions : [];
	return raw.filter(
		(row): row is StoredPrototypeHistoryEntry =>
			Boolean(row) &&
			typeof row.revision === 'string' &&
			SHA256_HEX.test(row.revision) &&
			typeof row.name === 'string' &&
			typeof row.importedAt === 'string'
	);
}

async function listCandidateRevisions(scope: HistoryScope, known: Set<string>): Promise<string[]> {
	if (typeof scope.bucket.list !== 'function') return [];
	const prefix = `${scope.root}/`;
	const found = new Set<string>();
	let cursor: string | undefined;
	for (let page = 0; page < MAX_LIST_PAGES && found.size < MAX_LIST_SCAN; page++) {
		const listed = await scope.bucket.list({ prefix, delimiter: '/', cursor });
		extractMetadataHashes(prefix, listed, found, known);
		if (!listed.truncated || !listed.cursor) break;
		cursor = listed.cursor;
	}
	return [...found].slice(0, MAX_LIST_SCAN);
}

export async function discoverProjectMetadata(
	scope: HistoryScope,
	known: Set<string>
): Promise<StoredPrototypeHistoryEntry[]> {
	const candidates = await listCandidateRevisions(scope, known);
	const found: StoredPrototypeHistoryEntry[] = [];
	for (const hash of candidates) {
		const obj = await scope.bucket.get(`${scope.root}/${hash}/metadata.json`);
		if (!obj) continue;
		try {
			const entry = validMetadata(JSON.parse(await obj.text()), scope.project, hash);
			if (entry) found.push(entry);
		} catch {
			continue;
		}
	}
	return found;
}

function compareEntries(a: PrototypeRevisionEntry, b: PrototypeRevisionEntry): number {
	if (a.latest !== b.latest) return a.latest ? -1 : 1;
	const ta = a.importedAt ? Date.parse(a.importedAt) : Number.NaN;
	const tb = b.importedAt ? Date.parse(b.importedAt) : Number.NaN;
	if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return tb - ta;
	if (Number.isNaN(ta) !== Number.isNaN(tb)) return Number.isNaN(ta) ? 1 : -1;
	return a.revision.localeCompare(b.revision);
}

function addCommentRevisions(
	byRev: Map<string, PrototypeRevisionEntry>,
	current: PrototypeCurrentManifest,
	comments: readonly StoredPrototypeComment[],
	counts: Map<string, number>
) {
	for (const row of comments) {
		if (!SHA256_HEX.test(row.revision) || byRev.has(row.revision)) continue;
		const commentCount = counts.get(row.revision) ?? 0;
		byRev.set(row.revision, {
			revision: row.revision,
			name: current.name,
			importedAt: null,
			latest: false,
			commentCount
		});
	}
}

export function mergeRevisionHistory(input: {
	current: PrototypeCurrentManifest;
	history: readonly StoredPrototypeHistoryEntry[];
	discovered: readonly StoredPrototypeHistoryEntry[];
	comments: readonly StoredPrototypeComment[];
}): PrototypeRevisionEntry[] {
	const counts = new Map<string, number>();
	for (const row of input.comments)
		if (SHA256_HEX.test(row.revision))
			counts.set(row.revision, (counts.get(row.revision) ?? 0) + 1);
	const byRev = new Map<string, PrototypeRevisionEntry>();
	for (const row of [...input.history, ...input.discovered]) {
		if (!byRev.has(row.revision))
			byRev.set(row.revision, {
				...row,
				latest: false,
				commentCount: counts.get(row.revision) ?? 0
			});
	}
	addCommentRevisions(byRev, input.current, input.comments, counts);
	const cur = byRev.get(input.current.revision);
	if (cur) {
		cur.latest = true;
		cur.name = input.current.name;
	} else {
		const commentCount = counts.get(input.current.revision) ?? 0;
		byRev.set(input.current.revision, {
			revision: input.current.revision,
			name: input.current.name,
			importedAt: input.current.updatedAt,
			latest: true,
			commentCount
		});
	}
	return [...byRev.values()].sort(compareEntries);
}

export async function loadProjectState(scope: HistoryScope) {
	const base = `${scope.root}/projects/${scope.project}`;
	const [current, history, comments] = await Promise.all([
		readJson<PrototypeCurrentManifest>(scope.bucket, `${base}/current.json`),
		readJson<StoredPrototypeHistory>(scope.bucket, `${base}/history.json`),
		readJson<StoredPrototypeComments>(scope.bucket, `${base}/comments.json`)
	]);
	const commentRows = Array.isArray(comments?.value?.messages) ? comments.value.messages : [];
	return {
		current,
		historyData: { stored: history, rows: validHistoryRows(history) },
		commentRows
	};
}

export async function isRevisionMember(
	scope: HistoryScope,
	revision: string,
	known: {
		current: PrototypeCurrentManifest;
		history: readonly StoredPrototypeHistoryEntry[];
		comments: readonly StoredPrototypeComment[];
	}
): Promise<string | null> {
	if (revision === known.current.revision) return known.current.name;
	const hit = known.history.find((r) => r.revision === revision);
	if (hit) return hit.name;
	const obj = await scope.bucket.get(`${scope.root}/${revision}/metadata.json`);
	if (obj) {
		try {
			const meta = validMetadata(JSON.parse(await obj.text()), scope.project, revision);
			if (meta) return meta.name;
		} catch {
			// Ignore unreadable metadata for hashes not proven to belong to this project.
		}
	}
	if (known.comments.some((m) => m.revision === revision)) return known.current.name;
	return null;
}

export async function upsertHistory(
	scope: HistoryScope,
	entry: StoredPrototypeHistoryEntry,
	previous: PrototypeCurrentManifest | null
): Promise<void> {
	const key = `${scope.root}/projects/${scope.project}/history.json`;
	for (let i = 0; i < MAX_ETAG_RETRIES; i++) {
		const stored = await readJson<StoredPrototypeHistory>(scope.bucket, key);
		const rows = validHistoryRows(stored);
		const seeded = stored ? rows : await seedOldHistory(scope, rows, previous);
		const next = seeded.some((r) => r.revision === entry.revision) ? seeded : [...seeded, entry];
		if (stored && next.length === rows.length) return;
		if (await putConditional(scope.bucket, key, { revisions: next }, stored?.etag)) return;
	}
	return hubFail('conflict');
}

async function seedOldHistory(
	scope: HistoryScope,
	rows: StoredPrototypeHistoryEntry[],
	previous: PrototypeCurrentManifest | null
) {
	const byRev = new Map(rows.map((r) => [r.revision, r]));
	if (previous && !byRev.has(previous.revision))
		byRev.set(previous.revision, {
			revision: previous.revision,
			name: previous.name,
			importedAt: previous.updatedAt
		});
	for (const meta of await discoverProjectMetadata(scope, new Set(byRev.keys())))
		if (!byRev.has(meta.revision)) byRev.set(meta.revision, meta);
	return [...byRev.values()];
}
