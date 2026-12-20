import { hubFail, hubHash } from '../../utils/development-tooling/hubJson';
import {
	discoverProjectMetadata,
	isRevisionMember,
	loadProjectState,
	mergeRevisionHistory,
	upsertHistory
} from './prototypeBundleHistory';
import {
	MAX_ETAG_RETRIES,
	MAX_PROTOTYPE_HTML_BYTES,
	MAX_PROTOTYPE_IMPORT_JSON_BYTES,
	appendComment,
	putConditional,
	readJson,
	readVerifiedHtml,
	summarizeManifest,
	toPublicComments,
	upsertIndex,
	verifyHtml,
	writeBundle
} from './prototypeBundleStorage';
import type {
	HistoryScope,
	PrototypeBundleRepositoryOptions,
	PrototypeBundleView,
	PrototypeCommentInput,
	PrototypeCurrentManifest,
	PrototypeImportInput,
	PrototypeProjectSummary,
	PrototypeRevisionHistory,
	PrototypeRevisionView,
	StoredPrototypeComments,
	StoredPrototypeIndex
} from './PrototypeBundleRepository.types';

export { MAX_PROTOTYPE_HTML_BYTES, MAX_PROTOTYPE_IMPORT_JSON_BYTES };

async function syncManifest(
	scope: HistoryScope,
	manifest: PrototypeCurrentManifest,
	bytes: number,
	previous: PrototypeCurrentManifest | null
) {
	await upsertIndex(scope.bucket, scope.root, manifest);
	const entry = {
		revision: manifest.revision,
		name: manifest.name,
		importedAt: manifest.updatedAt,
		bytes
	};
	await upsertHistory(scope, entry, previous);
}

async function resolveConflict(scope: HistoryScope, key: string, rev: string, bytes: number) {
	const latest = await readJson<PrototypeCurrentManifest>(scope.bucket, key);
	if (latest?.value.revision !== rev) return hubFail('revision-mismatch');
	await syncManifest(scope, latest.value, bytes, null);
	return summarizeManifest(latest.value);
}

/** Private per-owner R2 repository for prototype HTML revisions, manifests and comments. */
export class PrototypeBundleRepository {
	constructor(private readonly options: PrototypeBundleRepositoryOptions) {}

	private async scope(project = ''): Promise<HistoryScope> {
		const root = `prototypes/v1/${await hubHash(this.options.ownerId)}/output/prototypes`;
		return { bucket: this.options.bucket, root, project };
	}

	async listProjects(): Promise<PrototypeProjectSummary[]> {
		const { bucket, root } = await this.scope();
		const index = await readJson<StoredPrototypeIndex>(bucket, `${root}/projects.json`);
		const rows = Array.isArray(index?.value?.projects) ? index.value.projects : [];
		return rows.map(summarizeManifest).sort((a, b) => a.project.localeCompare(b.project));
	}

	async readProject(project: string): Promise<PrototypeBundleView> {
		const scope = await this.scope(project);
		const { current, commentRows } = await loadProjectState(scope);
		if (!current) return hubFail('not-found');
		const html = await readVerifiedHtml(scope.bucket, scope.root, current.value.revision);
		return { ...summarizeManifest(current.value), html, messages: toPublicComments(commentRows) };
	}

	async listRevisions(project: string): Promise<PrototypeRevisionHistory> {
		const scope = await this.scope(project);
		const { current, historyData, commentRows } = await loadProjectState(scope);
		if (!current) return hubFail('not-found');
		const known = new Set([current.value.revision, ...historyData.rows.map((r) => r.revision)]);
		const discovered = historyData.stored ? [] : await discoverProjectMetadata(scope, known);
		const revisions = mergeRevisionHistory({
			current: current.value,
			history: historyData.rows,
			discovered,
			comments: commentRows
		});
		const { name, revision: latestRevision } = current.value;
		return { project: current.value.project, name, latestRevision, revisions };
	}

	async readRevision(project: string, revision: string): Promise<PrototypeRevisionView> {
		const scope = await this.scope(project);
		const { current, historyData, commentRows } = await loadProjectState(scope);
		if (!current) return hubFail('not-found');
		const known = { current: current.value, history: historyData.rows, comments: commentRows };
		const name = await isRevisionMember(scope, revision, known);
		if (name === null) return hubFail('not-found');
		const html = await readVerifiedHtml(scope.bucket, scope.root, revision);
		const messages = toPublicComments(commentRows).filter((m) => m.revision === revision);
		const latestRevision = current.value.revision;
		return {
			project,
			name,
			revision,
			latestRevision,
			latest: revision === latestRevision,
			html,
			messages
		};
	}

	async importRevision(input: PrototypeImportInput): Promise<PrototypeProjectSummary> {
		const { bytes, revision } = await verifyHtml(input);
		const scope = await this.scope(input.project);
		const key = `${scope.root}/projects/${input.project}/current.json`;
		const current = await readJson<PrototypeCurrentManifest>(scope.bucket, key);
		if (current?.value.revision === revision) {
			await syncManifest(scope, current.value, bytes.byteLength, null);
			return summarizeManifest(current.value);
		}
		if ((current?.value.revision ?? null) !== input.previous) return hubFail('revision-mismatch');
		const updatedAt = new Date(this.options.now()).toISOString();
		const manifest: PrototypeCurrentManifest = {
			project: input.project,
			name: input.name,
			revision,
			updatedAt
		};
		await writeBundle(scope.bucket, scope.root, manifest, bytes);
		if (!(await putConditional(scope.bucket, key, manifest, current?.etag)))
			return resolveConflict(scope, key, revision, bytes.byteLength);
		await syncManifest(scope, manifest, bytes.byteLength, current?.value ?? null);
		return summarizeManifest(manifest);
	}

	async recordComment(input: PrototypeCommentInput, actorId: string): Promise<{ ok: true }> {
		const scope = await this.scope(input.project);
		const base = `${scope.root}/projects/${input.project}`;
		const current = await readJson<PrototypeCurrentManifest>(scope.bucket, `${base}/current.json`);
		if (!current) return hubFail('not-found');
		const at = new Date(this.options.now()).toISOString();
		for (let i = 0; i < MAX_ETAG_RETRIES; i++) {
			const stored = await readJson<StoredPrototypeComments>(scope.bucket, `${base}/comments.json`);
			const rows = Array.isArray(stored?.value?.messages) ? stored.value.messages : [];
			const next = appendComment(rows, current.value, input, { actorId, at });
			if (next === 'idempotent') return { ok: true };
			if (
				await putConditional(
					scope.bucket,
					`${base}/comments.json`,
					{ messages: next },
					stored?.etag
				)
			)
				return { ok: true };
		}
		return hubFail('conflict');
	}
}
