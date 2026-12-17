import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { splitNdjsonLines } from './bundleHelpers';
import type {
	ImportTrackerHubVerification,
	TrackerHubBundleManifest,
	UploadTrackerHubOptions,
	UploadTrackerHubResult
} from './exportBundle.types';
import { verifyTrackerHubBundle } from './importBundle';

const DEFAULT_MAX_BATCH_OPS = 500;
const DEFAULT_MAX_BATCH_BYTES = 1_500_000;

interface RemoteStatusPayload {
	ok: true;
	db_id: string;
	max: number;
	counts: {
		ops: number;
		items: number;
		item_notes: number;
		meta: number;
	};
}

/** Upload a verified Tracker hub bundle into a running Worker's admin import endpoints. */
export async function uploadTrackerHubBundle(
	bundleDir: string,
	options: UploadTrackerHubOptions
): Promise<UploadTrackerHubResult> {
	const startedAt = Date.now();
	const root = resolve(bundleDir);
	const manifest = verifyTrackerHubBundle(root);
	const baseUrl = options.url.replace(/\/+$/, '');
	const fetchFn = options.fetchImpl ?? fetch;
	const maxBatchOps = options.maxBatchOps ?? DEFAULT_MAX_BATCH_OPS;
	const maxBatchBytes = options.maxBatchBytes ?? DEFAULT_MAX_BATCH_BYTES;

	let uploadedMeta = 0;
	let uploadedOps = 0;
	let batches = 0;

	for (const chunk of manifest.chunks) {
		const lines = splitNdjsonLines(readFileSync(join(root, chunk.file), 'utf8'));
		if (chunk.table === 'meta') {
			const rows = lines.map((line) => JSON.parse(line) as { k: string; v: string });
			const res = await postJson<{ imported: number }>(
				fetchFn,
				`${baseUrl}/admin/import/meta`,
				options.token,
				{ rows }
			);
			uploadedMeta += res.imported;
			batches += 1;
		} else if (chunk.table === 'ops') {
			const stats = await uploadOpsLines(
				lines,
				{ fetchFn, url: `${baseUrl}/admin/import/ops`, token: options.token },
				{ maxBatchOps, maxBatchBytes }
			);
			uploadedOps += stats.applied;
			batches += stats.batches;
		}
	}

	const status = await getJson<RemoteStatusPayload>(
		fetchFn,
		`${baseUrl}/admin/import/status`,
		options.token
	);
	const verification = buildVerification(manifest, status);
	return {
		url: baseUrl,
		manifest,
		uploadedMeta,
		uploadedOps,
		batches,
		durationMs: Date.now() - startedAt,
		verification
	};
}

async function uploadOpsLines(
	lines: readonly string[],
	target: { fetchFn: typeof fetch; url: string; token: string },
	limits: { maxBatchOps: number; maxBatchBytes: number }
): Promise<{ applied: number; batches: number }> {
	let applied = 0;
	let batches = 0;
	let batch: unknown[] = [];
	let batchBytes = 16;

	const flush = async () => {
		if (batch.length === 0) return;
		const res = await postJson<{ applied: number }>(target.fetchFn, target.url, target.token, {
			ops: batch
		});
		applied += res.applied;
		batches += 1;
		batch = [];
		batchBytes = 16;
	};

	for (const line of lines) {
		const lineBytes = Buffer.byteLength(line, 'utf8') + 2;
		if (
			batch.length > 0 &&
			(batch.length >= limits.maxBatchOps || batchBytes + lineBytes > limits.maxBatchBytes)
		) {
			await flush();
		}
		batch.push(JSON.parse(line));
		batchBytes += lineBytes;
	}
	await flush();
	return { applied, batches };
}

async function postJson<T>(
	fetchFn: typeof fetch,
	url: string,
	token: string,
	payload: unknown
): Promise<T> {
	const response = await fetchFn(url, {
		method: 'POST',
		headers: {
			authorization: `Bearer ${token}`,
			'content-type': 'application/json'
		},
		body: JSON.stringify(payload)
	});
	if (!response.ok) {
		const text = await response.text().catch(() => '');
		throw new Error(`POST ${url} failed with HTTP ${response.status}: ${text}`);
	}
	return (await response.json()) as T;
}

async function getJson<T>(fetchFn: typeof fetch, url: string, token: string): Promise<T> {
	const response = await fetchFn(url, {
		method: 'GET',
		headers: { authorization: `Bearer ${token}` }
	});
	if (!response.ok) {
		const text = await response.text().catch(() => '');
		throw new Error(`GET ${url} failed with HTTP ${response.status}: ${text}`);
	}
	return (await response.json()) as T;
}

function buildVerification(
	manifest: TrackerHubBundleManifest,
	status: RemoteStatusPayload
): ImportTrackerHubVerification {
	const actual = {
		dbId: status.db_id,
		maxSeq: status.max,
		ops: status.counts.ops,
		items: status.counts.items,
		item_notes: status.counts.item_notes
	};
	const expected = {
		dbId: manifest.dbId,
		maxSeq: manifest.maxSeq,
		ops: manifest.counts.ops,
		items: manifest.counts.items,
		item_notes: manifest.counts.item_notes
	};
	const dbIdMatch = actual.dbId === expected.dbId;
	const maxSeqMatch = actual.maxSeq === expected.maxSeq;
	const opsMatch = actual.ops === expected.ops;
	const itemsMatch = actual.items === expected.items;
	const itemNotesMatch = actual.item_notes === expected.item_notes;
	return {
		ok: dbIdMatch && maxSeqMatch && opsMatch && itemsMatch && itemNotesMatch,
		dbIdMatch,
		maxSeqMatch,
		opsMatch,
		itemsMatch,
		itemNotesMatch,
		expected,
		actual
	};
}
