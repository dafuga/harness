import { hubFail, hubHash } from '../../utils/development-tooling/hubJson';
import type {
	PrototypeBucket,
	PrototypeComment,
	PrototypeCommentInput,
	PrototypeCurrentManifest,
	PrototypeImportInput,
	PrototypeProjectSummary,
	PrototypeRevisionMetadata,
	StoredPrototypeComment,
	StoredPrototypeIndex,
	VersionedJson
} from './PrototypeBundleRepository.types';

export const MAX_PROTOTYPE_HTML_BYTES = 5 * 1_048_576;
export const MAX_PROTOTYPE_IMPORT_JSON_BYTES = 6 * 1_048_576 + 16_384;
export const MAX_ETAG_RETRIES = 5;
export const SHA256_HEX = /^[a-f0-9]{64}$/;

export const summarizeManifest = (m: PrototypeCurrentManifest): PrototypeProjectSummary => ({
	project: m.project,
	name: m.name,
	revision: m.revision
});

function isMatchingMeta(
	raw: unknown,
	project: string,
	hash: string
): raw is PrototypeRevisionMetadata {
	if (!raw || typeof raw !== 'object') return false;
	const meta = raw as Partial<PrototypeRevisionMetadata>;
	return meta.project === project && meta.sha256 === hash && meta.revision === hash;
}

export function validMetadata(
	raw: unknown,
	project: string,
	hash: string
): { revision: string; name: string; importedAt: string; bytes?: number } | null {
	if (!isMatchingMeta(raw, project, hash)) return null;
	if (typeof raw.name !== 'string' || typeof raw.importedAt !== 'string') return null;
	const bytes = typeof raw.bytes === 'number' && Number.isFinite(raw.bytes) ? raw.bytes : undefined;
	return {
		revision: hash,
		name: raw.name,
		importedAt: raw.importedAt,
		...(bytes !== undefined ? { bytes } : {})
	};
}

function addCandidate(segment: string, found: Set<string>, known: Set<string>) {
	if (SHA256_HEX.test(segment) && !known.has(segment)) found.add(segment);
}

export function extractMetadataHashes(
	prefix: string,
	listed: R2Objects,
	found: Set<string>,
	known: Set<string>
) {
	for (const entry of listed.delimitedPrefixes ?? []) {
		if (entry.startsWith(prefix))
			addCandidate(entry.slice(prefix.length).replace(/\/$/, ''), found, known);
	}
	for (const obj of listed.objects ?? []) {
		if (obj.key.startsWith(prefix) && obj.key.endsWith('/metadata.json'))
			addCandidate(obj.key.slice(prefix.length, -'/metadata.json'.length), found, known);
	}
}

export async function readVerifiedHtml(bucket: PrototypeBucket, root: string, revision: string) {
	const htmlObject = await bucket.get(`${root}/${revision}/index.html`);
	const html = htmlObject ? await htmlObject.text() : null;
	if (html === null || (await hubHash(html)) !== revision) return hubFail('artifact-corrupt');
	return html;
}

export async function readJson<T>(
	bucket: PrototypeBucket,
	key: string
): Promise<VersionedJson<T> | null> {
	const object = await bucket.get(key);
	if (!object) return null;
	try {
		return { value: JSON.parse(await object.text()) as T, etag: object.etag };
	} catch {
		return hubFail('artifact-corrupt');
	}
}

export async function putConditional(
	bucket: PrototypeBucket,
	key: string,
	value: unknown,
	etag?: string
) {
	const onlyIf: R2Conditional = etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' };
	return bucket.put(key, JSON.stringify(value), {
		onlyIf,
		httpMetadata: { contentType: 'application/json' }
	});
}

export function toPublicComments(rows: readonly StoredPrototypeComment[]): PrototypeComment[] {
	return rows.map(({ id, threadId, revision, text, at }) => ({ id, threadId, revision, text, at }));
}

export async function verifyHtml(input: PrototypeImportInput) {
	const bytes = new TextEncoder().encode(input.html);
	const lower = input.html.toLowerCase();
	if (!bytes.byteLength || !lower.includes('<html') || !lower.includes('</html>'))
		return hubFail('invalid-input');
	if (bytes.byteLength > MAX_PROTOTYPE_HTML_BYTES) return hubFail('artifact-too-large');
	const revision = await hubHash(bytes);
	return revision === input.sha256 ? { bytes, revision } : hubFail('invalid-input');
}

export async function writeBundle(
	bucket: PrototypeBucket,
	root: string,
	manifest: PrototypeCurrentManifest,
	bytes: Uint8Array
) {
	const meta: PrototypeRevisionMetadata = {
		...summarizeManifest(manifest),
		bytes: bytes.byteLength,
		sha256: manifest.revision,
		importedAt: manifest.updatedAt
	};
	await Promise.all([
		bucket.put(`${root}/${manifest.revision}/index.html`, bytes, {
			httpMetadata: { contentType: 'text/html; charset=utf-8' }
		}),
		bucket.put(`${root}/${manifest.revision}/metadata.json`, JSON.stringify(meta), {
			httpMetadata: { contentType: 'application/json' }
		})
	]);
}

export async function upsertIndex(
	bucket: PrototypeBucket,
	root: string,
	entry: PrototypeCurrentManifest
) {
	const indexKey = `${root}/projects.json`;
	const currentKey = `${root}/projects/${entry.project}/current.json`;
	for (let i = 0; i < MAX_ETAG_RETRIES; i++) {
		const [stored, latest] = await Promise.all([
			readJson<StoredPrototypeIndex>(bucket, indexKey),
			readJson<PrototypeCurrentManifest>(bucket, currentKey)
		]);
		const target = latest?.value ?? entry;
		const rows = Array.isArray(stored?.value?.projects) ? stored.value.projects : [];
		const next = [...rows.filter((r) => r.project !== target.project), target].sort((a, b) =>
			a.project.localeCompare(b.project)
		);
		if (await putConditional(bucket, indexKey, { projects: next }, stored?.etag)) return;
	}
	return hubFail('conflict');
}

function matchesRequest(row: StoredPrototypeComment, input: PrototypeCommentInput, actor: string) {
	if (row.actorId !== actor || row.revision !== input.revision || row.text !== input.text)
		return false;
	return !input.threadId || row.threadId === input.threadId;
}

export function appendComment(
	rows: StoredPrototypeComment[],
	current: PrototypeCurrentManifest,
	input: PrototypeCommentInput,
	meta: { actorId: string; at: string }
): StoredPrototypeComment[] | 'idempotent' {
	const existing = rows.find((r) => r.requestId === input.requestId);
	if (existing) {
		return matchesRequest(existing, input, meta.actorId)
			? 'idempotent'
			: hubFail('request-conflict');
	}
	if (current.revision !== input.revision) return hubFail('revision-mismatch');
	if (input.threadId) {
		const threadRows = rows.filter((r) => r.threadId === input.threadId);
		if (!threadRows.length || threadRows.some((r) => r.revision !== input.revision))
			return hubFail('anchor-conflict');
	}
	const next: StoredPrototypeComment = {
		id: crypto.randomUUID(),
		threadId: input.threadId ?? crypto.randomUUID(),
		revision: input.revision,
		text: input.text,
		at: meta.at,
		requestId: input.requestId,
		actorId: meta.actorId
	};
	return [...rows, next];
}
