import { existsSync } from 'node:fs';
import { appendFile, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';

const requestSchema = z.looseObject({
	kind: z.enum(['task', 'structured']),
	cwd: z.string(),
	model: z.string(),
	prompt: z.string(),
	images: z.array(z.string()).optional(),
	schema: z.unknown().optional()
});

/** Wait for unclaimed model requests, or for the build to end. */
export async function nextRequests(home: string, waitMs = 480_000) {
	const deadline = Date.now() + waitMs;
	for (;;) {
		const requests = await claim(join(home, 'queue'));
		if (requests.length) return { status: 'requests', requests };
		if (existsSync(join(home, 'build.exit')))
			return {
				status: 'build-ended',
				exit: (await readFile(join(home, 'build.exit'), 'utf8')).trim()
			};
		if (Date.now() > deadline) return { status: 'waiting' };
		await delay(500);
	}
}

async function claim(queue: string) {
	const claimed = [];
	for (const step of await readdir(queue)) {
		const directory = join(queue, step);
		if (existsSync(join(directory, 'claimed')) || !existsSync(join(directory, 'request.json')))
			continue;
		const request = requestSchema.parse(
			JSON.parse(await readFile(join(directory, 'request.json'), 'utf8'))
		);
		await writeFile(join(directory, 'claimed'), '');
		await writeFile(join(directory, 'prompt.md'), request.prompt);
		claimed.push({
			step,
			kind: request.kind,
			model: request.model,
			cwd: request.cwd,
			promptFile: join(directory, 'prompt.md'),
			images: request.images ?? [],
			schema: request.schema
		});
	}
	return claimed;
}

/** Answer one request with the helper's final reply, or decline it when no file is given. */
export async function replyToRequest(home: string, step: string, file: string | undefined) {
	if (!/^step-[A-Za-z0-9]+$/.test(step)) throw new Error('Unknown relay step.');
	const directory = join(home, 'queue', step);
	const request = requestSchema.parse(
		JSON.parse(await readFile(join(directory, 'request.json'), 'utf8'))
	);
	const text = file ? await readFile(file, 'utf8') : undefined;
	const answer =
		text === undefined
			? { status: 'failed' }
			: {
					status: 'completed',
					model: request.model,
					data: request.kind === 'task' ? text : JSON.parse(text)
				};
	const line = {
		step,
		kind: request.kind,
		model: request.model,
		status: answer.status,
		at: new Date().toISOString()
	};
	await appendFile(join(home, 'relay.ndjson'), JSON.stringify(line) + '\n');
	await writeFile(join(directory, 'response.pending'), JSON.stringify(answer), { mode: 0o600 });
	await rename(join(directory, 'response.pending'), join(directory, 'response.json'));
}
