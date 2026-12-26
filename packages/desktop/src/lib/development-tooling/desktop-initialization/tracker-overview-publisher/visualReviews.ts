import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
let busy = false;
let cursor = 0;
const directory = join(homedir(), '.local/state/harness/test-units/reviews');
function lookupRecordKey(record: unknown, lookup: string[]): string | null {
	if (!record || typeof record !== 'object' || !('key' in record)) return null;
	return typeof record.key === 'string' && lookup.includes(record.key) ? record.key : null;
}

function lookupRecords(reply: unknown): unknown[] | null {
	if (!reply || typeof reply !== 'object' || !('records' in reply)) return null;
	return Array.isArray(reply.records) ? reply.records : null;
}

async function pendingKeys(dir: string): Promise<string[]> {
	const files = new Set(await readdir(dir));
	return [...files]
		.filter((n) => /^[0-9a-f]{64}\.pending$/.test(n) && !files.has(n.slice(0, 64) + '.receipt'))
		.map((n) => n.slice(0, 64));
}

async function processLookupBatch(
	lookup: string[],
	context: {
		send: (body: string) => Promise<Response>;
		actor: string;
		current: () => boolean;
		dir: string;
	}
): Promise<boolean> {
	const response = await context.send(JSON.stringify({ lookup }));
	if (!context.current() || !response.ok) return !context.current();
	const records = lookupRecords(await response.json());
	if (!records) return true;
	for (const record of records) {
		if (!context.current()) return true;
		const key = lookupRecordKey(record, lookup);
		if (!key) continue;
		const input = await readCandidate(context.dir, key);
		if (input) await accept(input, record, context);
	}
	return records.length > 0;
}

async function syncSingleReview(
	key: string,
	context: {
		send: (body: string) => Promise<Response>;
		actor: string;
		current: () => boolean;
		dir: string;
	}
) {
	const input = await readCandidate(context.dir, key);
	if (!input || !context.current()) return;
	const response = await context.send(input.body);
	if (response.ok && context.current()) await accept(input, await response.json(), context);
}

export async function syncVisualReview(
	send: (body: string) => Promise<Response>,
	actor: string,
	current: () => boolean,
	dir = directory
) {
	if (busy) return;
	busy = true;
	const context = { send, actor, current, dir };
	try {
		const keys = await pendingKeys(dir);
		if (!keys.length || !current()) return;
		if (keys.length > 1) {
			cursor %= keys.length;
			const lookup = keys.slice(cursor, cursor + 32);
			cursor += lookup.length;
			if (await processLookupBatch(lookup, context)) return;
		}
		await syncSingleReview(keys[0]!, context);
	} finally {
		busy = false;
	}
}

function isValidBuildApproval(
	result: Record<string, unknown>,
	request: Record<string, unknown>
): boolean {
	return (
		result.scope === 'build-reference' &&
		result.id === request.id &&
		result.partHash === request.partHash &&
		result.prototypeHash === request.prototypeHash &&
		result.version === request.version &&
		typeof result.at === 'string' &&
		Number.isFinite(Date.parse(result.at))
	);
}

async function accept(
	{ key, body }: { key: string; body: string },
	data: unknown,
	{ actor, current, dir }: { actor: string; current: () => boolean; dir: string }
) {
	const result = verifiedDecision(data, key, actor);
	if (!result || !current()) return;
	const request = JSON.parse(body);
	if (request.build && result.action === 'approve') {
		if (!isValidBuildApproval(result, request)) return;
		const index = join(dir, createHash('sha256').update(request.id).digest('hex') + '.build');
		const previous = await readFile(index, 'utf8').catch((e) => {
			if (e.code === 'ENOENT') return null;
			throw e;
		});
		if (previous !== request.build.previous && previous !== key) return;
		await writeFile(index + '.tmp', key, { mode: 0o600 });
		await rename(index + '.tmp', index);
	}
	await writeFile(join(dir, key + '.receipt'), JSON.stringify(result), {
		flag: 'wx',
		mode: 0o600
	});
}

async function readCandidate(dir: string, expected: string) {
	const name = expected + '.pending';
	const path = join(dir, name),
		stat = await lstat(path);
	if (!stat.isFile() || stat.size > 12500000) return;
	const body = await readFile(path, 'utf8');
	const key = createHash('sha256').update(body).digest('hex');
	if (key !== name.slice(0, 64)) return;

	return { key, body };
}

function verifiedDecision(data: unknown, key: string, actor: string) {
	const result = data as Record<string, unknown>;
	if (
		result?.key !== key ||
		result.actor !== actor ||
		(result.action !== 'approve' && result.action !== 'reject')
	)
		return;
	return result;
}
