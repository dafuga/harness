import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
let busy = false;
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
		const input = await readNext(dir);
		if (!input || !current()) return;
		const { key, body } = input;
		const response = await send(body);
		if (!response.ok || !current()) return;
		const result = await verifiedDecision(response, key, actor);
		if (!result || !current()) return;
		const request = JSON.parse(body);
		if (request.build && result.action === 'approve') {
			if (
				result.scope !== 'build-reference' ||
				result.id !== request.id ||
				result.partHash !== request.partHash ||
				result.prototypeHash !== request.prototypeHash ||
				result.version !== request.version ||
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
	} finally {
		busy = false;
	}
}

async function readNext(dir: string) {
	const files = new Set(await readdir(dir));
	const name = [...files].find(
		(n) => /^[0-9a-f]{64}\.pending$/.test(n) && !files.has(n.slice(0, 64) + '.receipt')
	);
	if (!name) return;
	const path = join(dir, name),
		stat = await lstat(path);
	if (!stat.isFile() || stat.size > 12500000) return;
	const body = await readFile(path, 'utf8');
	const key = createHash('sha256').update(body).digest('hex');
	if (key !== name.slice(0, 64)) return;

	return { key, body };
}

async function verifiedDecision(response: Response, key: string, actor: string) {
	const result = await response.json();
	if (
		result?.key !== key ||
		result.actor !== actor ||
		!['approve', 'reject'].includes(result.action)
	)
		return;
	return result;
}
