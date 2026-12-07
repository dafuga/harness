import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ModuleTaskRunnerAdapter } from '../../../src/adapters/agents-providers/ModuleTaskRunnerAdapter';
import type { TaskRunInput } from '../../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { syntheticPng } from '../../support/syntheticPng';

const claudeDone =
	'{"type":"system","subtype":"init","model":"claude-haiku-5-5"}\n{"type":"result","is_error":false,"result":"Built"}';
const codexDone = '{"type":"turn.completed","model":"gpt-6-luna"}';

let folder: string;
let crop: string;
beforeAll(async () => {
	folder = await mkdtemp(join(tmpdir(), 'task-images-'));
	crop = join(folder, 'shared-1.png');
	await writeFile(crop, syntheticPng(42, 21));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

/** Run one task through a fake process and keep the command and the prompt it was given. */
async function ran(input: Partial<TaskRunInput>) {
	const seen: { command: string[]; prompt: string }[] = [];
	const runner = new ModuleTaskRunnerAdapter(async (command, given) => {
		seen.push({ command, prompt: given.prompt });
		return { code: 0, stdout: given.provider === 'codex' ? codexDone : claudeDone };
	});
	await runner.run({
		...{ provider: 'claude', model: 'claude-haiku-5-5', intelligence: 'medium' },
		...{ cwd: '.', prompt: 'Build the Pill.', signal: new AbortController().signal },
		...input
	});
	return seen[0];
}

describe('the pictures a Claude task is given', () => {
	test('are attached to the prompt as image blocks, not left as paths to read', async () => {
		const { command, prompt } = await ran({ images: [crop] });
		expect(command).toEqual(expect.arrayContaining(['--input-format', 'stream-json']));
		expect(prompt.endsWith('\n')).toBe(true);
		const message = JSON.parse(prompt);
		expect(message).toMatchObject({ type: 'user', message: { role: 'user' } });
		const [text, ...pictures] = message.message.content;
		expect(text).toMatchObject({ type: 'text' });
		expect(text.text).toContain('Build the Pill.');
		expect(pictures).toHaveLength(1);
		expect(pictures[0]).toMatchObject({
			type: 'image',
			source: { type: 'base64', media_type: 'image/png' }
		});
		expect(Buffer.from(pictures[0].source.data, 'base64').equals(syntheticPng(42, 21))).toBe(true);
	});

	test('are named in the text, so the worker knows what the pictures are', async () => {
		const { prompt } = await ran({ images: [crop] });
		expect(JSON.parse(prompt).message.content[0].text).toContain('shared-1.png');
	});

	test('a picture that cannot be read stays a path to read, and the input stays valid', async () => {
		const gone = join(folder, 'gone.png');
		const { command, prompt } = await ran({ images: [gone, crop] });
		expect(command).toEqual(expect.arrayContaining(['--input-format', 'stream-json']));
		const [text, ...pictures] = JSON.parse(prompt).message.content;
		expect(pictures).toHaveLength(1);
		expect(text.text).toContain(JSON.stringify(gone));
	});

	test('when none can be attached the prompt is plain text that names every path, as before', async () => {
		const gone = join(folder, 'gone.png');
		const { command, prompt } = await ran({ images: [gone] });
		expect(command).not.toContain('--input-format');
		expect(prompt).toContain('Read these extracted frame images before editing:');
		expect(prompt).toContain(JSON.stringify(gone));
		expect(prompt.startsWith('{')).toBe(false);
	});

	test('a task with no pictures is sent as before: plain text, no input format', async () => {
		const { command, prompt } = await ran({});
		expect(command).not.toContain('--input-format');
		expect(prompt).toContain('Build the Pill.');
		expect(prompt.startsWith('{')).toBe(false);
	});

	test('a Codex task keeps its pictures on the command line, not in the prompt', async () => {
		const { command, prompt } = await ran({
			...{ provider: 'codex', model: 'gpt-6-luna', intelligence: 'medium' },
			images: [crop]
		});
		expect(command).toEqual(expect.arrayContaining(['-i', crop]));
		expect(prompt).toContain('Build the Pill.');
		expect(prompt.startsWith('{')).toBe(false);
	});
});
