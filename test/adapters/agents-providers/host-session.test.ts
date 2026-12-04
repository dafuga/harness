import { mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { HostSessionAdapter } from '../../../src/adapters/agents-providers/HostSessionAdapter';
import { structuredDesignCall } from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';

const sample = {
	cwd: '/fixture',
	model: 'claude-haiku-5-5',
	intelligence: 'medium',
	prompt: 'MOCK'
};

async function requestIn(queue: string) {
	return expect
		.poll(async () => {
			const [step] = await readdir(queue);
			if (!step) return undefined;
			const path = join(queue, step, 'request.json');
			return readFile(path, 'utf8').then(JSON.parse, () => undefined);
		})
		.toMatchObject({ version: 1, prompt: sample.prompt });
}

async function answer(queue: string, value: unknown) {
	const [step] = await readdir(queue);
	const pending = join(queue, step, 'pending-response.json');
	await writeFile(pending, JSON.stringify(value));
	await rename(pending, join(queue, step, 'response.json'));
}

test('exchanges a structured model request with images and removes private message files', async () => {
	const queue = await mkdtemp(join(tmpdir(), 'harness-host-session-'));
	vi.stubEnv('HARNESS_HOST_SESSION_QUEUE', queue);
	try {
		const bytes = Buffer.from([0xff, 0xd8]);
		const result = structuredDesignCall(sample.cwd, {
			model: sample.model,
			effort: sample.intelligence,
			prompt: sample.prompt,
			schema: z.string(),
			budget: 1,
			signal: AbortSignal.timeout(2000),
			images: [bytes]
		});
		await requestIn(queue);
		const [step] = await readdir(queue);
		const attachment = join(queue, step, 'image-0.jpg');
		const message = JSON.parse(await readFile(join(queue, step, 'request.json'), 'utf8'));
		expect(message).toEqual({
			...sample,
			version: 1,
			kind: 'structured',
			schema: { $schema: 'http://json-schema.org/draft-07/schema#', type: 'string' },
			images: [attachment]
		});
		expect(await readFile(attachment)).toEqual(bytes);
		await answer(queue, { status: 'completed', model: 'host-codex', data: 'Synthetic reply' });
		await expect(result).resolves.toMatchObject({ model: 'host-codex', data: 'Synthetic reply' });
		expect(await readdir(queue)).toEqual([]);
	} finally {
		vi.unstubAllEnvs();
		await rm(queue, { recursive: true, force: true });
	}
});

test('retains task identity and cleans up declined or cancelled turns', async () => {
	const queue = await mkdtemp(join(tmpdir(), 'harness-host-session-'));
	try {
		const adapter = new HostSessionAdapter(queue);
		const resume = 'e56005ef-51cf-481e-bd3a-cca1c2a097d0';
		const task = { ...sample, provider: 'claude' as const, session: { resume } };
		const result = adapter.run({ ...task, signal: AbortSignal.timeout(2000) });
		await requestIn(queue);
		await answer(queue, { status: 'completed', model: 'host-codex', data: 'Edits complete' });
		await expect(result).resolves.toMatchObject({
			reportedModel: 'host-codex',
			sessions: [{ sessionId: resume }]
		});

		const declined = adapter.run({ ...task, signal: AbortSignal.timeout(2000) });
		const rejected = expect(declined).rejects.toThrow('declined the model request');
		await requestIn(queue);
		await answer(queue, { status: 'failed' });
		await rejected;

		const controller = new AbortController();
		const stopped = expect(adapter.run({ ...task, signal: controller.signal })).rejects.toThrow(
			'cancelled'
		);
		await requestIn(queue);
		controller.abort(new Error('cancelled'));
		await stopped;
		expect(await readdir(queue)).toEqual([]);
	} finally {
		await rm(queue, { recursive: true, force: true });
	}
});
