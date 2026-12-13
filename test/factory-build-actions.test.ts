import { afterEach, expect, it } from 'vitest';
import {
	buildFactoryTaskPrompt,
	judgeFactoryStep
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import {
	approvedPlanRepo,
	gitCommitPart,
	readDoorLockPlan
} from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());
const COMMIT_REPLY = { 'git:commit': { reply: { commit: '3f2a9c1e7b' } } };
const UNSCRIPTED_GIT =
	'Called git:commit with no scripted $actions reply in the row sample; script a realistic one.';
/** Rows the judge expects to finish: not failure-lane and not a declared stop. */
const successRows = (part: FactoryPlannedPart) =>
	part.judgeRows
		.filter((row) => row.lane !== 'failure' && row.scenario !== 'failure')
		.filter((row) => row.scenario !== 'refused-action' && row.scenario !== 'transition')
		.map((row) => row.id);
const expectOutsidePrompt = (prompt: string) => {
	expect(prompt).toContain("deps.git('commit'");
	expect(prompt).toContain('node:child_process');
	expect(prompt).toContain('$actions');
	expect(prompt).toContain('Every success row whose code calls an outside action');
};
const outputs = (part: FactoryPlannedPart) =>
	`{ ${part.contract.outputs.map((f) => `${JSON.stringify(f)}: 'x'`).join(', ')} }`;

it('gives parts with outside actions recording deps and refuses code that reaches the host', async () => {
	const pin = readDoorLockPlan(
		await approvedPlanRepo(repos.make('factory-build-outside-'))
	).parts.find((candidate) => candidate.stepId === 'verify-pin')!;
	const gitPart = gitCommitPart(pin);
	const body = `\tconst done = await deps.git('commit', { paths: ['factory.json'] });\n\treturn ${outputs(pin)};`;
	const host = [
		`const cp = process.getBuiltinModule('node:child_process');`,
		`import { execFileSync } from 'node:child_process';`,
		`const fs = require('fs');`
	];
	for (const line of host) {
		const judged = await judgeFactoryStep(
			gitPart,
			`${line}\nexport async function executeVerifyPin(input, deps) {\n${body}\n}`
		);
		expect(judged.verdicts.every((v) => !v.passed && v.reason.startsWith('host-access'))).toBe(
			true
		);
	}
	const code = `export async function executeVerifyPin(input, deps) {
	for (const name of ${JSON.stringify(pin.contract.inputs)}) if (input[name] === undefined) throw Object.assign(new Error('missing'), { code: 'E_COMMIT_FAILED' });
	try { await deps.git('commit', { paths: ['factory.json'] }); }
	catch (error) { throw Object.assign(new Error('commit failed'), { code: error.code }); }
	return ${outputs(pin)};
}`;
	const base = Object.fromEntries(pin.contract.inputs.map((name) => [name, `${name}-v`]));
	const commitFails = { ...base, $actions: { 'git:commit': { error: 'E_COMMIT_FAILED' } } };
	const unscripted = await judgeFactoryStep(gitPart, code, {
		samples: { 'verify-pin:commit-fails': commitFails }
	});
	const succeeding = successRows(gitPart);
	expect(succeeding.length).toBeGreaterThan(0);
	for (const v of unscripted.verdicts.filter((v) => succeeding.includes(v.rowId))) {
		expect([v.passed, v.reason]).toEqual([false, UNSCRIPTED_GIT]);
	}
	const judged = await judgeFactoryStep(gitPart, code, {
		samples: {
			...Object.fromEntries(succeeding.map((id) => [id, { ...base, $actions: COMMIT_REPLY }])),
			'verify-pin:commit-fails': commitFails
		}
	});
	expect(judged.verdicts.map((v) => [v.rowId, v.passed, v.reason])).toContainEqual([
		'verify-pin:commit-fails',
		true,
		'Refused the row inputs with E_COMMIT_FAILED.'
	]);
	expect(judged.verdicts.every((v) => v.passed)).toBe(true);
	const kept = judged.verdicts.find((v) => v.rowId === succeeding[0])?.sample;
	expect(kept).toMatchObject({ $actions: COMMIT_REPLY });
	expectOutsidePrompt(buildFactoryTaskPrompt(gitPart));
});

it('refuses an AI success row whose outside action has no scripted $actions reply', async () => {
	const decide = readDoorLockPlan(
		await approvedPlanRepo(repos.make('factory-build-ai-actions-'))
	).parts.find((candidate) => candidate.stepId === 'decide-unlock')!;
	const part = gitCommitPart({
		...decide,
		judgeRows: decide.judgeRows
			.filter((row) => row.lane === 'ai-replay')
			.map((row) => ({ ...row, expectedTools: [] }))
	});
	const code = `export async function executeDecideUnlock(input, deps) {
	const reply = await deps.model({ prompt: 'p', facts: input });
	const done = await deps.git('commit', { paths: ['factory.json'] });
	if (typeof done.commit !== 'string') throw Object.assign(new Error('no commit'), { code: 'E_COMMIT_FAILED' });
	return reply;
}`;
	const base = Object.fromEntries(part.contract.inputs.map((name) => [name, `${name}-v`]));
	const reply = Object.fromEntries(part.contract.outputs.map((field) => [field, { ok: true }]));
	const rows = part.judgeRows.filter(
		(row) => row.lane === 'ai-replay' && row.scenario === 'success'
	);
	expect(rows.length).toBeGreaterThan(0);
	const sample = (actions?: object) =>
		Object.fromEntries(
			rows.map((row) => [
				row.id,
				{ ...base, $model: { reply }, ...(actions ? { $actions: actions } : {}) }
			])
		);
	const unscripted = await judgeFactoryStep(part, code, { samples: sample() });
	const byId = (j: typeof unscripted, id: string) => j.verdicts.find((v) => v.rowId === id)!;
	expect([byId(unscripted, rows[0].id).passed, byId(unscripted, rows[0].id).reason]).toEqual([
		false,
		UNSCRIPTED_GIT
	]);
	const judged = await judgeFactoryStep(part, code, { samples: sample(COMMIT_REPLY) });
	expect(rows.map((row) => byId(judged, row.id).passed)).toEqual(rows.map(() => true));
});

it('refuses outside-action requests and scripted replies the live adapters would not accept', async () => {
	const pin = readDoorLockPlan(
		await approvedPlanRepo(repos.make('factory-build-shapes-'))
	).parts.find((candidate) => candidate.stepId === 'verify-pin')!;
	const part = gitCommitPart(pin, ['permission:fs:write-sheet']);
	const code = (request: string) => `export async function executeVerifyPin(input, deps) {
	for (const name of ${JSON.stringify(pin.contract.inputs)}) if (input[name] === undefined) throw Object.assign(new Error('missing'), { code: 'E_COMMIT_FAILED' });
	try { await deps.fs('write-sheet', ${request}); await deps.git('commit', { paths: ['sheet.png'] }); }
	catch (error) { throw Object.assign(new Error('commit failed'), { code: error.code }); }
	return ${outputs(pin)};
}`;
	const base = Object.fromEntries(pin.contract.inputs.map((name) => [name, `${name}-v`]));
	const written = { 'fs:write-sheet': { reply: { ok: true, path: 'sheet.png' } } };
	const succeeding = successRows(part);
	const judge = (request: string, actions: object) =>
		judgeFactoryStep(part, code(request), {
			samples: {
				...Object.fromEntries(succeeding.map((id) => [id, { ...base, $actions: actions }])),
				'verify-pin:commit-fails': {
					...base,
					$actions: { ...written, 'git:commit': { error: 'E_COMMIT_FAILED' } }
				}
			}
		});
	const reasons = async (request: string, actions: object) =>
		(await judge(request, actions)).verdicts
			.filter((v) => succeeding.includes(v.rowId))
			.map((v) => [v.passed, v.reason]);
	const good = "{ path: 'sheet.png', content: 'iVBORw0', encoding: 'base64' }";
	const bad = "{ path: 'sheet.png', data: 'iVBORw0', encoding: 'base64' }";
	const badRequest = await reasons(bad, { ...written, ...COMMIT_REPLY });
	expect(badRequest).toContainEqual([
		false,
		'Called fs:write-sheet without content; the live adapter takes { path, content, encoding? }.'
	]);
	const sha = { 'git:commit': { reply: { sha: '3f2a9c1e7b' } } };
	expect(await reasons(good, { ...written, ...sha })).toContainEqual([
		false,
		'Scripted git:commit reply has sha, which the live adapter never returns; it returns { commit }.'
	]);
	const judged = await judge(good, { ...written, ...COMMIT_REPLY });
	expect(judged.verdicts.every((v) => v.passed)).toBe(true);
	const prompt = buildFactoryTaskPrompt(part);
	expect(prompt).toContain(
		'fs:write-sheet takes { path, content, encoding? } and returns { ok, path }'
	);
	expect(prompt).toContain('git:commit takes { paths, message? } and returns { commit }');
});

import { authOperationIssue } from '../src/commands/development-tooling/factory-command/domainSettingsFactoryInputs';
it('rejects manufactured auth success and only accepts the exact server request', async () => {
	const fake = async () => ({ session: { authenticated: true, user: 'google-user' } });
	expect(await authOperationIssue('SignInGoogle', fake)).toContain('/api/auth/google');
	expect(await authOperationIssue('ReadSession', fake)).toContain('/api/auth/status');
	expect(
		await authOperationIssue('SignInGoogle', async (input) => ({
			request: { method: 'POST', path: '/api/auth/google', body: input }
		}))
	).toBeUndefined();
	expect(
		await authOperationIssue('SignOut', async () => ({
			request: { method: 'POST', path: '/api/auth/logout', body: null }
		}))
	).toBeUndefined();
});
it('rejects invented message URLs and feedback URL aliases', async () => {
	const fake = async (body: Record<string, unknown>) => ({
		request: { method: 'POST', url: '/hub/chief-messages', body }
	});
	expect(await authOperationIssue('SendChiefMessage', fake)).toContain('/api/hub-home/chat');
	expect(await authOperationIssue('SubmitFeedback', fake)).toContain('/api/feedback');
	expect(
		await authOperationIssue('SendChiefMessage', async (input) => ({
			request: {
				method: 'POST',
				path: '/api/hub-home/chat',
				body: { ...input, agentId: 'cos', itemId: 'cos', kind: 'message', question: null }
			}
		}))
	).toBeUndefined();
	expect(
		await authOperationIssue('SubmitFeedback', async (body) => ({
			request: { method: 'POST', path: '/api/feedback', body }
		}))
	).toBeUndefined();
});
it('rejects invented projects and requires the actual signed-in GET request', async () => {
	for (const name of ['ReadProject', 'ListProjects']) {
		const fake = async () => ({ project: { id: 'harness' }, projects: [] });
		expect(await authOperationIssue(name, fake)).toContain('/api/projects');
		expect(
			await authOperationIssue(name, async (input) => ({
				request: {
					method: 'GET',
					path: '/api/projects' + (input.projectId ? '/' + input.projectId : ''),
					body: null
				}
			}))
		).toBeUndefined();
	}
});
it('SetScope requests a server update instead of merely echoing a local value', async () => {
	expect(await authOperationIssue('SetScope', async ({ scope }) => ({ scope }))).toContain(
		'/api/hub-personal'
	);
	expect(
		await authOperationIssue('SetScope', async ({ scope }) => ({
			request: { method: 'POST', path: '/api/hub-personal', body: { action: 'set-scope', scope } }
		}))
	).toBeUndefined();
});
