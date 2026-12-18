import type {
	ChiefFetch,
	ChiefJobFence,
	ChiefOutboxRow,
	ChiefWebhookConfig,
	DrainSummary,
	OutboxSqlRow
} from './chiefAlerts.types';
import { readChiefMeta } from './chiefAlertsSchema';

const maxBackoffMultiplier = 16;

/** Validate outbound webhook URL (HTTPS, or loopback HTTP for local test sinks). */
export function validateWebhookUrl(raw: string, hasBearer: boolean): string {
	const url = new URL(raw);
	const allowed = url.protocol === 'https:' || isLoopbackHttp(url);
	if (!allowed || url.username || url.password || url.hash) {
		throw new TypeError('Chief webhook requires a clean HTTPS or loopback HTTP URL');
	}
	if (hasBearer && !allowed) {
		throw new TypeError('Chief webhook bearer requires HTTPS');
	}
	return url.toString();
}

function isLoopbackHttp(url: URL): boolean {
	if (url.protocol !== 'http:') return false;
	return url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
}

/** Drain due outbound CoS webhook rows while the Worker still holds the 'chief' fence. */
export async function drainChiefOutbox(options: {
	fence: ChiefJobFence;
	config: ChiefWebhookConfig;
	node: string;
	fetchImpl: ChiefFetch;
}): Promise<DrainSummary> {
	const { fence, config, node, fetchImpl } = options;
	if (!config.url) return { delivered: 0, failed: 0 };
	const targetUrl = validateWebhookUrl(config.url, Boolean(config.bearer));
	const batch = fence.run('chief', (sql, now, generation) => {
		if (readChiefMeta(sql, 'paused_at')) return { generation, rows: [] as ChiefOutboxRow[] };
		return { generation, rows: readDueOutbox(sql, now) };
	});
	if (!batch || batch.rows.length === 0) return { delivered: 0, failed: 0 };
	let delivered = 0;
	let failed = 0;
	for (const row of batch.rows) {
		if (!fence.verifyWorker('chief', batch.generation)) break;
		const outcome = await postWebhook({
			url: targetUrl,
			bearer: config.bearer,
			node,
			generation: batch.generation,
			timeoutMs: config.timeoutMs,
			row,
			fetchImpl
		});
		const committed = commitOutcome({
			fence,
			expectedGen: batch.generation,
			row,
			outcome,
			retryMs: config.retryMs
		});
		if (!committed) break;
		if (outcome.ok) delivered++;
		else failed++;
	}
	return { delivered, failed };
}

function readDueOutbox(sql: SqlStorage, now: number): ChiefOutboxRow[] {
	const rows = sql
		.exec<OutboxSqlRow>(
			`SELECT id, kind, item_id, payload, status, attempts, next_at, created_at, sent_at,
				last_error, fence_generation
			 FROM chief_outbox
			 WHERE status = 'pending' AND next_at <= ?
			 ORDER BY created_at, id
			 LIMIT 20`,
			now
		)
		.toArray();
	return rows.map((row) => ({
		id: row.id,
		kind: row.kind as ChiefOutboxRow['kind'],
		item_id: row.item_id,
		payload: row.payload,
		status: row.status as ChiefOutboxRow['status'],
		attempts: Number(row.attempts),
		next_at: Number(row.next_at),
		created_at: Number(row.created_at),
		sent_at: row.sent_at === null ? null : Number(row.sent_at),
		last_error: row.last_error,
		fence_generation: Number(row.fence_generation)
	}));
}

async function postWebhook(input: {
	url: string;
	bearer?: string;
	node: string;
	generation: number;
	timeoutMs: number;
	row: ChiefOutboxRow;
	fetchImpl: ChiefFetch;
}): Promise<{ ok: true } | { ok: false; error: string }> {
	const headers: Record<string, string> = {
		'content-type': 'application/json',
		'idempotency-key': input.row.id,
		'x-tracker-hub-node': input.node,
		'x-tracker-fence-generation': String(input.generation)
	};
	if (input.bearer) headers.authorization = `Bearer ${input.bearer}`;
	try {
		const response = await input.fetchImpl(input.url, {
			method: 'POST',
			headers,
			body: input.row.payload,
			redirect: 'manual',
			signal: AbortSignal.timeout(input.timeoutMs)
		});
		await response.body?.cancel();
		if (response.ok) return { ok: true };
		return { ok: false, error: `HTTP ${response.status}` };
	} catch (error) {
		const name = error instanceof Error ? error.name : 'Error';
		return { ok: false, error: name === 'TimeoutError' ? 'timeout' : name };
	}
}

function commitOutcome(input: {
	fence: ChiefJobFence;
	expectedGen: number;
	row: ChiefOutboxRow;
	outcome: { ok: true } | { ok: false; error: string };
	retryMs: number;
}): boolean {
	const { fence, expectedGen, row, outcome, retryMs } = input;
	const applied = fence.run('chief', (sql, now, currentGen) => {
		if (currentGen !== expectedGen) return false;
		if (outcome.ok) {
			sql.exec(
				`UPDATE chief_outbox
				 SET status = 'sent', sent_at = ?, last_error = NULL, fence_generation = ?
				 WHERE id = ?`,
				now,
				currentGen,
				row.id
			);
			return true;
		}
		const attempts = row.attempts + 1;
		const delay = retryMs * Math.min(maxBackoffMultiplier, 2 ** Math.max(0, attempts - 1));
		sql.exec(
			`UPDATE chief_outbox
			 SET attempts = ?, next_at = ?, last_error = ?, fence_generation = ?
			 WHERE id = ?`,
			attempts,
			now + delay,
			outcome.error,
			currentGen,
			row.id
		);
		return true;
	});
	return applied === true;
}

/** Return the earliest timestamp for the next DO alarm (next digest or pending outbox retry). */
export function nextChiefAlarmAt(sql: SqlStorage): number | null {
	const outbox = sql
		.exec<{
			next_at: number | null;
		}>("SELECT min(next_at) AS next_at FROM chief_outbox WHERE status = 'pending'")
		.one().next_at;
	const paused = Boolean(readChiefMeta(sql, 'paused_at'));
	const rawDigest = readChiefMeta(sql, 'next_digest_at');
	const digest = rawDigest ? Number(rawDigest) : null;
	const dueOutbox = !paused && outbox !== null ? Number(outbox) : null;
	if (dueOutbox !== null && digest !== null) return Math.min(dueOutbox, digest);
	return dueOutbox ?? digest;
}
