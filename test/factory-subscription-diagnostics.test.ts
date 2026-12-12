import { subscriptionData } from '../src/commands/development-tooling/factory-command/factoryRunOutput';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { liveModelCaller } from '../src/commands/development-tooling/factory-command/factoryRunSubscription';

const homes: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

const privateText = 'SYNTHETIC_PRIVATE_INPUT';
const makeRequest = (stepId: string) => ({
	stepId,
	model: 'gpt-6-luna',
	effort: 'medium',
	maxBudgetUsd: 1,
	prompt: stepId + ' ' + privateText,
	schema: z.strictObject({ result: z.string() }),
	images: [Buffer.from(stepId).toString('base64')]
});

function fakeCodex(stderr: string, exit: number) {
	const home = mkdtempSync(join(tmpdir(), 'factory-diag-'));
	homes.push(home);
	vi.stubEnv('PATH', home).stubEnv('HOME', home);
	writeFileSync(join(home, 'diagnostic'), stderr);
	writeFileSync(
		join(home, 'codex'),
		`#!${process.execPath}
const fs = require('node:fs');
if(process.argv[2] === 'login') { console.error('Logged in using ChatGPT'); process.exit(0); }
const input = fs.readFileSync(0,'utf8');
const cwd = process.cwd();
const id = fs.readFileSync(process.argv[process.argv.indexOf('-i')+1],'utf8');
const schema = JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--output-schema')+1],'utf8'));
if (!input.includes(id+' ${privateText}') || !schema.required.includes('result')) process.exit(93);
fs.appendFileSync(__dirname+'/calls',JSON.stringify({id,cwd})+'\\n');
if (id === 'success') { console.log(JSON.stringify({result:id})); }
else {
 process.stderr.write(fs.readFileSync(__dirname+'/diagnostic'));
 process.exitCode = ${exit};
}
`,
		{ mode: 0o700 }
	);
	const calls = () =>
		readFileSync(join(home, 'calls'), 'utf8')
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line));
	return { calls, run: liveModelCaller(home) };
}

async function failure(promise: Promise<unknown>) {
	const error = await promise.then(
		() => undefined,
		(cause: Error) => cause
	);
	expect(error).toMatchObject({ code: 'E_MODEL_EXEC' });
	expect(error!.message).not.toMatch(
		/SYNTHETIC|Bearer|private\.invalid|factory-subscription|output-schema\.json/
	);
	expect(error!.message.length).toBeLessThan(150);
	return error!.message;
}

test.each([
	[
		'ERROR: failed to create response\nCaused by: invalid schema for response_format\nERROR: task failed',
		'schema rejected'
	],
	[
		'2026-01-01T10:00:00Z ERROR codex_core::state: SQLite error: database is locked\nERROR: task failed',
		'local state busy'
	],
	['ERROR: unexpected status 429 Too Many Requests\nERROR: task failed', 'usage limit'],
	['ERROR: token refresh failed: refresh_token_reused\nERROR: task failed', 'login rejected'],
	[
		'ERROR: argument parsing failed\nerror: unexpected argument --private',
		'CLI arguments rejected'
	],
	[
		'ERROR: service failed\nCaused by:\n    0: failed to acquire lock\nERROR: task failed',
		'local state busy'
	],
	[
		'ERROR: service failed\nCaused by:\n    0: intermittent connection reset by peer\nERROR: task failed',
		'connection failure'
	],
	['ERROR: service failed\nCaused by: ENOTFOUND\nERROR: task failed', 'connection failure'],
	['ERROR: model is unavailable\nERROR: invalid schema for response_format', 'schema rejected'],
	['WARN model not found\nERROR: task failed', 'model unavailable'],
	['ERROR: Too many open files (os error 24)', 'local resource limit'],
	['user\n429 connection quota ignored prompt\nERROR: task failed', 'execution failed']
])('reports a fixed category and exit status for %s', async (stderr, category) => {
	const { calls, run } = fakeCodex(
		stderr + '\nBearer ' + privateText + ' https://private.invalid/',
		17
	);
	const message = await failure(run(makeRequest('failure')));
	expect(message).toContain(category);
	expect(message).toMatch(/exit 17, \d+ bytes, 1 images?/);
	expect(calls()).toHaveLength(1);
});

test('scans a bounded tail of large stderr without echoing the prompt or retrying', async () => {
	const { calls, run } = fakeCodex(
		'user\n' +
			privateText.repeat(50000) +
			'\nERROR: stream disconnected before completion\nERROR: task failed',
		19
	);
	expect(await failure(run(makeRequest('failure')))).toMatch(/connection failure.*exit 19/);
	expect(calls()).toHaveLength(1);
});

test('keeps a diagnostic preceding a long stderr trailer and receives no stdout in the error', async () => {
	const { calls, run } = fakeCodex(
		'ERROR: database is locked\n' + privateText.repeat(50000) + '\nERROR: task failed',
		18
	);
	expect(await failure(run(makeRequest('failure')))).toMatch(/local state busy.*exit 18/);
	expect(calls()).toHaveLength(1);
});

test('classifies a child stopped by the combined output bound without inventing an exit code', async () => {
	const { calls, run } = fakeCodex(privateText.repeat(400000), 21);
	expect(await failure(run(makeRequest('failure')))).toMatch(/output limit.*exit unavailable/);
	expect(calls()).toHaveLength(1);
});

test('two simultaneous calls isolate their schema, images and cleanup during an intermittent disconnect', async () => {
	const { calls, run } = fakeCodex(
		'Reconnecting... 5/5\nERROR: failed to send request\nCaused by: ECONNRESET\nERROR: task failed',
		1
	);
	const [good, message] = await Promise.all([
		run(makeRequest('success')),
		failure(run(makeRequest('interrupted')))
	]);
	expect(good).toMatchObject({ data: { result: 'success' }, costUsd: 0 });
	expect(message).toMatch(/connection failure.*exit 1,/);
	const log = calls();
	expect(log.map((v) => v.id).sort()).toEqual(['interrupted', 'success']);
	expect(new Set(log.map((v) => v.cwd)).size).toBe(2);
	for (const entry of log) expect(existsSync(entry.cwd)).toBe(false);
});

test.each(['E_CROP_BOARD_MISMATCH', 'E_CROP_OUT_OF_BOUNDS', 'E_CROP_FULL_BOARD', privateText])(
	'exposes only fixed crop diagnostics from a local refinement',
	(diagnostic) => {
		const schema = z.string().superRefine((_, ctx) => {
			ctx.addIssue({
				code: 'custom',
				params: { diagnostic },
				message: privateText,
				path: [privateText]
			});
		});
		const request = { ...makeRequest('select-and-crop'), schema };
		const parse = (stepId: string) =>
			subscriptionData({ ...request, stepId }, JSON.stringify(privateText));
		const expected = diagnostic === privateText ? '' : ', ' + diagnostic;
		expect(() => parse(request.stepId)).toThrow(
			'E_MODEL_OUTPUT: Codex response schema mismatch (1 issue' + expected + ').'
		);
		expect(() => parse('other')).toThrow(
			'E_MODEL_OUTPUT: Codex response schema mismatch (1 issue).'
		);
	}
);

test.each([
	[{ artboardId: privateText, x: 0 }, 'artboardId', 'E_CROP_BOARD_MISMATCH'],
	[{ artboardId: 'wide', x: -1 }, 'x', 'E_CROP_OUT_OF_BOUNDS']
])('labels enum and numeric issues without disclosing map keys', (value, field, code) => {
	const schema = z.strictObject({
		[privateText]: z.strictObject({
			artboardId: z.enum(['wide', 'phone']),
			x: z.int().nonnegative()
		})
	});
	const parse = () =>
		subscriptionData(
			{ ...makeRequest('select-and-crop'), schema },
			JSON.stringify({ [privateText]: value })
		);
	expect(parse).toThrow(
		expect.objectContaining({
			code: 'E_MODEL_OUTPUT',
			message:
				'E_MODEL_OUTPUT: Codex response schema mismatch (1 issue, fields ' +
				field +
				', ' +
				code +
				').'
		})
	);
});
