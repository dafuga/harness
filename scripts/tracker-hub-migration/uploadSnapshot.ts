import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitNdjsonLines } from './bundleHelpers';
import { verifyTrackerHubBundle } from './importBundle';
import type { TrackerHubBundleChunk, UploadTrackerHubOptions } from './exportBundle.types';
import type { Receipt, Report, Row } from './uploadSnapshot.types';

function decode(root: string, chunk: TrackerHubBundleChunk) {
	const lines = splitNdjsonLines(readFileSync(join(root, chunk.file), 'utf8'));
	const header = chunk.file.startsWith('chunks/snapshot-') ? JSON.parse(lines.shift()!) : undefined;
	const rows = lines.map((line) => {
		const row = JSON.parse(line) as Row;
		if (chunk.table !== 'ops') return row;
		const { rawFields, ...op } = row;
		if (typeof rawFields !== 'string') throw new Error('Re-export with exact operation fields');
		return { ...op, fields: rawFields, actor: op.actor ?? null };
	});
	const columns: string[] = header
		? header.columns.map((c: { name: string }) => c.name)
		: Object.keys(rows[0] ?? {});
	return { columns, rows, offset: header?.offset };
}

function* split(rows: Row[], options: UploadTrackerHubOptions) {
	let batch: Row[] = [];
	let bytes = 0;
	for (const row of rows) {
		const size = Buffer.byteLength(JSON.stringify(row)) + 1;
		if (
			batch.length &&
			(bytes + size > (options.maxBatchBytes ?? 1500000) ||
				batch.length >= (options.maxBatchOps ?? 500))
		) {
			yield batch;
			batch = [];
			bytes = 0;
		}
		batch.push(row);
		bytes += size;
	}
	yield batch;
}

async function send(options: UploadTrackerHubOptions, path: string, body?: unknown) {
	const url = new URL('/admin/import/' + path, options.url);
	if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
		throw new Error('HTTPS required');
	const response = await (options.fetchImpl ?? fetch)(url, {
		method: body ? 'POST' : 'GET',
		redirect: 'error',
		headers: { authorization: 'Bearer ' + options.token, 'content-type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined
	});
	if (!response.ok) throw new Error('Snapshot ' + path + ' HTTP ' + response.status);
	return response.json();
}

function compare(report: Report, receipt: Receipt, rows: Row[], columns: string[]) {
	if (receipt.count !== rows.length) throw new Error('Snapshot count mismatch');
	for (const name of columns) {
		const hash = createHash('sha256')
			.update(JSON.stringify(rows.map((row) => row[name])))
			.digest('hex');
		if (receipt.columns[name] !== hash) throw new Error('Snapshot column mismatch: ' + name);
		report.columns[name] = (report.columns[name] ?? 0) + rows.length;
	}
	report.rows += rows.length;
}

async function verifyUploadedSnapshot(
	options: UploadTrackerHubOptions,
	manifest: ReturnType<typeof verifyTrackerHubBundle>,
	report: Record<string, Report>
) {
	const { ops, items, item_notes, meta, optionalTables } = manifest.counts;
	for (const [table, n] of Object.entries({ ...optionalTables, ops, items, item_notes, meta })) {
		if (
			report[table]?.rows !== n ||
			Object.values(report[table].columns).some((count) => count !== n)
		)
			throw new Error('Incomplete snapshot: ' + table);
	}
	const inventory = (await send(options, 'snapshot')) as {
		tables: Record<string, number>;
		counts: Record<string, number>;
	};
	if (Object.keys(report).length !== Object.keys(inventory.tables).length)
		throw new Error('Unexpected snapshot tables');
	for (const [table, r] of Object.entries(report)) {
		if (inventory.tables[table] !== r.rows) throw new Error('Stored count mismatch: ' + table);
	}
	for (const table of ['runs', 'outgoing_drafts', 'machines']) {
		if (inventory.counts[table] !== optionalTables[table])
			throw new Error('Live count mismatch: ' + table);
	}
	const status = (await send(options, 'status')) as {
		db_id: string;
		max: number;
		counts: Record<string, number>;
	};
	if (
		status.db_id !== manifest.dbId ||
		status.max !== manifest.maxSeq ||
		status.counts.meta !== meta ||
		status.counts.ops !== ops ||
		status.counts.items !== items ||
		status.counts.item_notes !== item_notes
	)
		throw new Error('Live Worker projection mismatch');
	return { ...status.counts, ...inventory.counts };
}

/** Send a fenced native snapshot and verify every persisted column without returning row contents. */
export async function uploadSnapshot(
	root: string,
	source: string,
	options: UploadTrackerHubOptions
) {
	const manifest = verifyTrackerHubBundle(root);
	const { optionalTables } = manifest.counts;
	if (
		manifest.excludedMetaKeys.length ||
		!('items' in optionalTables) ||
		!('item_notes' in optionalTables)
	)
		throw new Error('Full snapshot required. Export with --include-spoke-cursors');
	const report: Record<string, Report> = Object.create(null);
	for (const chunk of manifest.chunks) {
		const { table } = chunk;
		const current = (report[table] ??= { rows: 0, columns: Object.create(null) });
		const decoded = decode(root, chunk);
		if (decoded.offset !== undefined && decoded.offset !== current.rows)
			throw new Error('Snapshot gap in ' + table);
		for (const rows of split(decoded.rows, options)) {
			const payload = { source, table, offset: current.rows, columns: decoded.columns, rows };
			try {
				compare(
					current,
					(await send(options, 'snapshot', payload)) as Receipt,
					rows,
					decoded.columns
				);
			} catch (error) {
				throw new Error(table + ' offset ' + current.rows + ': ' + (error as Error).message);
			}
		}
	}
	return { report, counts: await verifyUploadedSnapshot(options, manifest, report) };
}

if (import.meta.main) {
	const [root, source, url] = process.argv.slice(2);
	const token = process.env.TRACKER_HUB_IMPORT_TOKEN;
	if (!root || !source || !url || !token)
		throw new Error(
			'Expected bundle directory, source node, target origin and TRACKER_HUB_IMPORT_TOKEN'
		);
	uploadSnapshot(root, source, { url, token })
		.then((result) => console.log(JSON.stringify(result, null, 2)))
		.catch((error) => {
			console.error(error.message);
			process.exitCode = 1;
		});
}
