import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { beforeEach, test, vi } from 'vitest';
import { z } from 'zod';
import { evaluateAgent } from '../../src/utils/agents-providers/evaluateAgent';
import { runLoopEvaluatorProcess } from '../../src/utils/execution-runtimes/runLoopEvaluatorProcess';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

vi.mock('../../src/utils/execution-runtimes/runLoopEvaluatorProcess', () => ({
	runLoopEvaluatorProcess: vi.fn()
}));

type Result = { code: number; stdout: string; stderr: string };
type Fake = (directory: string, command: string[], options: unknown) => Promise<Result>;

const runner = vi.mocked(runLoopEvaluatorProcess);
const schema = z.strictObject({ ok: z.boolean() });
const input = { model: 'fake-model', prompt: 'evidence', schema };
const ok: Result = { code: 0, stdout: '', stderr: '' };

beforeEach(() => {
	runner.mockReset();
});

function outputPath(command: string[]): string {
	return command[command.indexOf('--output-last-message') + 1];
}

function useFake(fake: Fake): void {
	runner.mockImplementation(fake as never);
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{
			unitId: 'function.agents-providers-evaluate-agent',
			symbol: 'evaluateAgent',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

// Writes the given verdict text (skipped when empty) and reports the temp directory used.
async function runWith(text: string, code = 0): Promise<{ directory: string; error?: unknown }> {
	let directory = '';
	useFake(async (dir, command) => {
		directory = dir;
		if (text) await writeFile(outputPath(command), text);
		return { ...ok, code };
	});
	const error = await evaluateAgent(input).then(
		() => undefined,
		(caught: unknown) => caught
	);
	return { directory, error };
}

test('returns-typed-verdict', async () => {
	useFake(async (_dir, command) => {
		await writeFile(outputPath(command), '{"ok":true}');
		return ok;
	});
	await expect(evaluateAgent(input)).resolves.toEqual({ ok: true });
	expect(runner).toHaveBeenCalledTimes(1);
	record('returns-typed-verdict', [
		{
			name: 'schema-valid verdict is returned',
			input: { model: 'fake-model' },
			output: { ok: true }
		}
	]);
});

test('bounded-readonly-command', async () => {
	let seen: { directory: string; command: string[]; options: unknown } | undefined;
	useFake(async (directory, command, options) => {
		seen = { directory, command, options };
		await writeFile(outputPath(command), '{"ok":true}');
		return ok;
	});
	await evaluateAgent(input);
	if (!seen) throw new Error('evaluator was not called');
	const { directory, command, options } = seen;
	expect(command).toEqual([
		'codex',
		'exec',
		'--ephemeral',
		'--ignore-user-config',
		'--ignore-rules',
		'--skip-git-repo-check',
		'--sandbox',
		'read-only',
		'-m',
		'fake-model',
		'-c',
		'approval_policy="never"',
		'-c',
		'model_provider="openai"',
		'-c',
		'model_reasoning_effort="medium"',
		'--output-schema',
		join(directory, 'schema.json'),
		'--output-last-message',
		join(directory, 'verdict.json'),
		'-'
	]);
	expect(options).toEqual({ input: 'evidence', timeoutMs: 180000, maxBuffer: 2000000 });
	expect(basename(directory).startsWith('harness-evaluator-')).toBe(true);
	record('bounded-readonly-command', [
		{
			name: 'read-only bounded codex argv',
			input: { model: 'fake-model' },
			output: { sandbox: 'read-only' }
		}
	]);
});

test('writes-json-schema', async () => {
	let stored: unknown;
	let directory = '';
	useFake(async (dir, command) => {
		directory = dir;
		stored = JSON.parse(await readFile(join(dir, 'schema.json'), 'utf8'));
		await writeFile(outputPath(command), '{"ok":true}');
		return ok;
	});
	await evaluateAgent(input);
	expect(stored).toEqual(JSON.parse(JSON.stringify(z.toJSONSchema(schema))));
	expect(existsSync(directory)).toBe(false);
	record('writes-json-schema', [
		{
			name: 'schema file matches zod JSON schema',
			input: { model: 'fake-model' },
			output: { written: true }
		}
	]);
});

test('nonzero-exit', async () => {
	const { directory, error } = await runWith('{"ok":true}', 1);
	expect(error).toMatchObject({
		name: 'ExpectedCliError',
		message: 'The semantic evaluator exited unsuccessfully.'
	});
	expect(existsSync(directory)).toBe(false);
	record('nonzero-exit', [
		{
			name: 'nonzero exit is an expected CLI error',
			input: { model: 'fake-model' },
			error: 'ExpectedCliError'
		}
	]);
});

test('missing-verdict', async () => {
	const { directory, error } = await runWith('');
	expect(error).toMatchObject({ code: 'ENOENT' });
	expect(existsSync(directory)).toBe(false);
	record('missing-verdict', [
		{ name: 'missing verdict file rejects', input: { model: 'fake-model' }, error: 'ENOENT' }
	]);
});

test('invalid-or-wrong-verdict', async () => {
	const notJson = await runWith('not json');
	expect(notJson.error).toBeInstanceOf(SyntaxError);
	const offSchema = await runWith('{"other":1}');
	expect(offSchema.error).toMatchObject({ name: 'ZodError' });
	expect(existsSync(notJson.directory)).toBe(false);
	expect(existsSync(offSchema.directory)).toBe(false);
	record('invalid-or-wrong-verdict', [
		{ name: 'invalid JSON verdict rejects', input: { model: 'fake-model' }, error: 'SyntaxError' },
		{ name: 'off-schema verdict rejects', input: { model: 'fake-model' }, error: 'ZodError' }
	]);
});
