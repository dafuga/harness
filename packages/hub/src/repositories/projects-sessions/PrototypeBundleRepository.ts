import { hubFail, hubHash } from '../../utils/development-tooling/hubJson';
import type {
	PrototypeBucket,
	PrototypeBundleRepositoryOptions,
	PrototypeBundleView,
	PrototypeCommentInput,
	PrototypeCurrentManifest,
	PrototypeImportInput,
	PrototypeProjectSummary,
	PrototypeRevisionMetadata,
	StoredPrototypeComment,
	StoredPrototypeComments,
	StoredPrototypeIndex,
	VersionedJson
} from './PrototypeBundleRepository.types';

export const MAX_PROTOTYPE_HTML_BYTES = 1_048_576;
export const MAX_PROTOTYPE_IMPORT_JSON_BYTES = 6 * MAX_PROTOTYPE_HTML_BYTES + 16_384;
const MAX_ETAG_RETRIES = 5;
const summarize = (m: PrototypeCurrentManifest): PrototypeProjectSummary => ({
	project: m.project,
	name: m.name,
	revision: m.revision
});

async function readJson<T>(bucket: PrototypeBucket, key: string): Promise<VersionedJson<T> | null> {
	const object = await bucket.get(key);
	if (!object) return null;
	try {
		return { value: JSON.parse(await object.text()) as T, etag: object.etag };
	} catch {
		return hubFail('artifact-corrupt');
	}
}

async function putConditional(bucket: PrototypeBucket, key: string, value: unknown, etag?: string) {
	const onlyIf: R2Conditional = etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' };
	return bucket.put(key, JSON.stringify(value), {
		onlyIf,
		httpMetadata: { contentType: 'application/json' }
	});
}

function matchesRequest(row: StoredPrototypeComment, input: PrototypeCommentInput, actor: string) {
	if (row.actorId !== actor || row.revision !== input.revision || row.text !== input.text)
		return false;
	return !input.threadId || row.threadId === input.threadId;
}

async function verifyHtml(input: PrototypeImportInput) {
	const bytes = new TextEncoder().encode(input.html);
	const lower = input.html.toLowerCase();
	if (!bytes.byteLength || !lower.includes('<html') || !lower.includes('</html>'))
		return hubFail('invalid-input');
	if (bytes.byteLength > MAX_PROTOTYPE_HTML_BYTES) return hubFail('artifact-too-large');
	const revision = await hubHash(bytes);
	return revision === input.sha256 ? { bytes, revision } : hubFail('invalid-input');
}

async function writeBundle(
	bucket: PrototypeBucket,
	root: string,
	manifest: PrototypeCurrentManifest,
	bytes: Uint8Array
) {
	const meta: PrototypeRevisionMetadata = {
		...summarize(manifest),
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

async function upsertIndex(bucket: PrototypeBucket, root: string, entry: PrototypeCurrentManifest) {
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

function appendComment(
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
	if (input.threadId && !rows.some((r) => r.threadId === input.threadId))
		return hubFail('anchor-conflict');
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

/** Private per-owner R2 repository for prototype HTML revisions, manifests and comments. */
export class PrototypeBundleRepository {
	constructor(private readonly options: PrototypeBundleRepositoryOptions) {}

	private async root() {
		return `prototypes/v1/${await hubHash(this.options.ownerId)}/output/prototypes`;
	}

	async listProjects(): Promise<PrototypeProjectSummary[]> {
		const index = await readJson<StoredPrototypeIndex>(
			this.options.bucket,
			`${await this.root()}/projects.json`
		);
		const rows = Array.isArray(index?.value?.projects) ? index.value.projects : [];
		return rows.map(summarize).sort((a, b) => a.project.localeCompare(b.project));
	}

	async readProject(project: string): Promise<PrototypeBundleView> {
		const root = await this.root();
		const current = await readJson<PrototypeCurrentManifest>(
			this.options.bucket,
			`${root}/projects/${project}/current.json`
		);
		if (!current) return hubFail('not-found');
		const manifest = current.value;
		const [htmlObject, comments] = await Promise.all([
			this.options.bucket.get(`${root}/${manifest.revision}/index.html`),
			readJson<StoredPrototypeComments>(
				this.options.bucket,
				`${root}/projects/${project}/comments.json`
			)
		]);
		const html = htmlObject ? await htmlObject.text() : null;
		if (html === null || (await hubHash(html)) !== manifest.revision)
			return hubFail('artifact-corrupt');
		const messages = (Array.isArray(comments?.value?.messages) ? comments.value.messages : []).map(
			({ id, threadId, revision, text, at }) => ({ id, threadId, revision, text, at })
		);
		return { ...summarize(manifest), html, messages };
	}

	async importRevision(input: PrototypeImportInput): Promise<PrototypeProjectSummary> {
		const { bytes, revision } = await verifyHtml(input);
		const root = await this.root();
		const key = `${root}/projects/${input.project}/current.json`;
		const current = await readJson<PrototypeCurrentManifest>(this.options.bucket, key);
		if (current?.value.revision === revision) {
			await upsertIndex(this.options.bucket, root, current.value);
			return summarize(current.value);
		}
		if ((current?.value.revision ?? null) !== input.previous) return hubFail('revision-mismatch');
		const manifest: PrototypeCurrentManifest = {
			project: input.project,
			name: input.name,
			revision,
			updatedAt: new Date(this.options.now()).toISOString()
		};
		await writeBundle(this.options.bucket, root, manifest, bytes);
		if (!(await putConditional(this.options.bucket, key, manifest, current?.etag)))
			return this.resolveConflict(root, key, revision);
		await upsertIndex(this.options.bucket, root, manifest);
		return summarize(manifest);
	}

	async recordComment(input: PrototypeCommentInput, actorId: string): Promise<{ ok: true }> {
		const root = await this.root();
		const current = await readJson<PrototypeCurrentManifest>(
			this.options.bucket,
			`${root}/projects/${input.project}/current.json`
		);
		if (!current) return hubFail('not-found');
		const key = `${root}/projects/${input.project}/comments.json`;
		const at = new Date(this.options.now()).toISOString();
		for (let i = 0; i < MAX_ETAG_RETRIES; i++) {
			const stored = await readJson<StoredPrototypeComments>(this.options.bucket, key);
			const rows = Array.isArray(stored?.value?.messages) ? stored.value.messages : [];
			const next = appendComment(rows, current.value, input, { actorId, at });
			if (next === 'idempotent') return { ok: true };
			if (await putConditional(this.options.bucket, key, { messages: next }, stored?.etag))
				return { ok: true };
		}
		return hubFail('conflict');
	}

	private async resolveConflict(root: string, key: string, revision: string) {
		const latest = await readJson<PrototypeCurrentManifest>(this.options.bucket, key);
		if (latest?.value.revision !== revision) return hubFail('revision-mismatch');
		await upsertIndex(this.options.bucket, root, latest.value);
		return summarize(latest.value);
	}
}
