import { test, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { evaluateAgent } from '../../src/utils/agents-providers/evaluateAgent';
import { runLoopEvaluatorProcess } from '../../src/utils/execution-runtimes/runLoopEvaluatorProcess';

vi.mock('../../src/utils/execution-runtimes/runLoopEvaluatorProcess', () => ({
	runLoopEvaluatorProcess: vi.fn()
}));

const evaluator = vi.mocked(runLoopEvaluatorProcess);
const schema = z.strictObject({ ok: z.boolean() });
const input = { model: 'fake-model', prompt: 'evidence', schema };
const recordedInput = { model: 'fake-model', prompt: 'evidence', schema: z.toJSONSchema(schema) };
const subject = {
	unitId: 'function.agents-providers-evaluate-agent',
	symbol: 'evaluateAgent',
	evidence: 'examples-cases'
};

/** Replace the evaluator with a fake that writes `verdict` to the last-message path and exits with `code`. */
function respond(verdict: string | null, code = 0) {
	evaluator.mockReset();
	evaluator.mockImplementation(async (_directory, command) => {
		if (verdict !== null) {
			await writeFile(command[command.indexOf('--output-last-message') + 1], verdict);
		}
		return { code, stdout: '', stderr: '' } as never;
	});
}

test('evaluateAgent resolves with the schema-validated verdict', async () => {
	respond('{"ok":true}');
	const verdict = await evaluateAgent(input);
	expect(verdict).toEqual({ ok: true });
	expect(evaluator).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{ ...subject, state: 'returns-typed-verdict', file: 'returns-typed-verdict.json' },
		[{ name: 'valid verdict resolves typed', input: recordedInput, output: { ok: true } }]
	);
});

test('evaluateAgent runs a bounded read-only codex command', async () => {
	respond('{"ok":true}');
	await evaluateAgent(input);
	const [directory, command, options] = evaluator.mock.calls[0] as unknown as [
		string,
		string[],
		unknown
	];
	const expectedCommand = [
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
	];
	expect(command).toEqual(expectedCommand);
	expect(options).toEqual({ input: 'evidence', timeoutMs: 180000, maxBuffer: 2000000 });
	expect(basename(directory).startsWith('harness-evaluator-')).toBe(true);
	recordExampleCases(
		{ ...subject, state: 'bounded-readonly-command', file: 'bounded-readonly-command.json' },
		[
			{
				name: 'codex exec runs read-only with bounded options',
				input: recordedInput,
				output: {
					command: expectedCommand,
					options: { input: 'evidence', timeoutMs: 180000, maxBuffer: 2000000 }
				}
			}
		]
	);
});

test('evaluateAgent writes the JSON schema before the run and removes the directory after', async () => {
	let schemaOnDisk: unknown;
	evaluator.mockReset();
	evaluator.mockImplementation(async (directory, command) => {
		schemaOnDisk = JSON.parse(await readFile(join(directory, 'schema.json'), 'utf8'));
		await writeFile(command[command.indexOf('--output-last-message') + 1], '{"ok":true}');
		return { code: 0, stdout: '', stderr: '' } as never;
	});
	await evaluateAgent(input);
	expect(schemaOnDisk).toEqual(JSON.parse(JSON.stringify(z.toJSONSchema(schema))));
	const directory = (evaluator.mock.calls[0] as unknown as [string])[0];
	expect(existsSync(directory)).toBe(false);
	recordExampleCases({ ...subject, state: 'writes-json-schema', file: 'writes-json-schema.json' }, [
		{
			name: 'schema file matches the zod JSON schema',
			input: recordedInput,
			output: { schemaWritten: true, directoryRemoved: true }
		}
	]);
});

test('evaluateAgent rejects a non-zero evaluator exit and removes the directory', async () => {
	respond('{"ok":true}', 1);
	await expect(evaluateAgent(input)).rejects.toMatchObject({
		name: 'ExpectedCliError',
		message: 'The semantic evaluator exited unsuccessfully.'
	});
	const directory = (evaluator.mock.calls[0] as unknown as [string])[0];
	expect(existsSync(directory)).toBe(false);
	recordExampleCases({ ...subject, state: 'nonzero-exit', file: 'nonzero-exit.json' }, [
		{
			name: 'exit code 1 is an expected CLI error',
			input: recordedInput,
			error: 'ExpectedCliError: The semantic evaluator exited unsuccessfully.'
		}
	]);
});

test('evaluateAgent rejects when the verdict file is missing', async () => {
	respond(null, 0);
	await expect(evaluateAgent(input)).rejects.toMatchObject({ code: 'ENOENT' });
	const directory = (evaluator.mock.calls[0] as unknown as [string])[0];
	expect(existsSync(directory)).toBe(false);
	recordExampleCases({ ...subject, state: 'missing-verdict', file: 'missing-verdict.json' }, [
		{ name: 'exit 0 without a verdict file is ENOENT', input: recordedInput, error: 'ENOENT' }
	]);
});

test('evaluateAgent rejects invalid JSON and off-schema verdicts', async () => {
	respond('not json');
	await expect(evaluateAgent(input)).rejects.toThrow(SyntaxError);
	const invalidDirectory = (evaluator.mock.calls[0] as unknown as [string])[0];
	expect(existsSync(invalidDirectory)).toBe(false);

	// respond() resets the mock, so the second run's directory is read after its own call.
	respond('{"other":1}');
	await expect(evaluateAgent(input)).rejects.toMatchObject({ name: 'ZodError' });
	const offSchemaDirectory = (evaluator.mock.calls[0] as unknown as [string])[0];
	expect(existsSync(offSchemaDirectory)).toBe(false);
	recordExampleCases(
		{ ...subject, state: 'invalid-or-wrong-verdict', file: 'invalid-or-wrong-verdict.json' },
		[
			{ name: 'non-JSON verdict is a SyntaxError', input: recordedInput, error: 'SyntaxError' },
			{ name: 'off-schema verdict is a ZodError', input: recordedInput, error: 'ZodError' }
		]
	);
});
