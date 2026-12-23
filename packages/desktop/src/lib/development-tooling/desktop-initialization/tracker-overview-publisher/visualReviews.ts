import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
let busy = false;
let cursor = 0;
const directory = join(homedir(), '.local/state/harness/test-units/reviews');
export async function syncVisualReview(
	send: (body: string) => Promise<Response>,
	actor: string,
	current: () => boolean,
	dir = directory
) {
	if (busy) return;
	busy = true;
	try {
		const files = new Set(await readdir(dir));
		const keys = [...files]
			.filter((n) => /^[0-9a-f]{64}\.pending$/.test(n) && !files.has(n.slice(0, 64) + '.receipt'))
			.map((n) => n.slice(0, 64));
		if (!keys.length || !current()) return;
		if (keys.length > 1) {
			cursor %= keys.length;
			const lookup = keys.slice(cursor, cursor + 32);
			cursor += lookup.length;
			const response = await send(JSON.stringify({ lookup }));
			if (!current()) return;
			if (response.ok) {
				const reply: unknown = await response.json();
				if (
					!reply ||
					typeof reply !== 'object' ||
					!('records' in reply) ||
					!Array.isArray(reply.records)
				)
					return;
				const records: unknown[] = reply.records;
				for (const record of records ?? []) {
					if (!current()) return;
					if (
						!record ||
						typeof record !== 'object' ||
						!('key' in record) ||
						typeof record.key !== 'string' ||
						!lookup.includes(record.key)
					)
						continue;
					const input = await readCandidate(dir, record.key);
					if (input) await accept(input, record, actor, current, dir);
				}
				if (records?.length) return;
			}
		}
		const input = await readCandidate(dir, keys[0]!);
		if (!input || !current()) return;
		const response = await send(input.body);
		if (response.ok && current()) await accept(input, await response.json(), actor, current, dir);
	} finally {
		busy = false;
	}
}

async function accept(
	{ key, body }: { key: string; body: string },
	data: unknown,
	actor: string,
	current: () => boolean,
	dir: string
) {
	const result = verifiedDecision(data, key, actor);
	if (!result || !current()) return;
	const request = JSON.parse(body);
	if (request.build && result.action === 'approve') {
		if (
			result.scope !== 'build-reference' ||
			result.id !== request.id ||
			result.partHash !== request.partHash ||
			result.prototypeHash !== request.prototypeHash ||
			result.version !== request.version ||
			typeof result.at !== 'string' ||
			!Number.isFinite(Date.parse(result.at))
		)
			return;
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
