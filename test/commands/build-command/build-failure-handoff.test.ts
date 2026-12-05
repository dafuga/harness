import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { handOffPart } from '../../../src/commands/development-tooling/build-command/buildFailureHandoff';
import type { FailureSort } from '../../../src/commands/development-tooling/build-command/buildFailureSort.types';
import { createTempDirectory } from '../../support/temporary';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

const png = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(24)]);
let root = '';
const git = (...args: string[]) =>
	execFileSync(
		'git',
		['-c', 'user.email=a@b.c', '-c', 'user.name=t', '-c', 'core.hooksPath=/dev/null', ...args],
		{ cwd: root, encoding: 'utf8' }
	).trim();
async function put(path: string, content: string | Buffer) {
	await mkdir(join(root, path, '..'), { recursive: true });
	await writeFile(join(root, path), content);
}

/** A failed Pill as a build leaves it: its crop, the tester's folder and the worker's commit. */
async function failedPill() {
	const plan = buildPlanFixture();
	const build = receiptFixture(plan).taskBuild!;
	const part = build.parts.find((row) => row.component === 'Pill')!;
	await put(`${plan.folder}/shared-1.png`, png);
	await put('tested/shared-1.built-desktop.png', png);
	await put(
		'tested/shared-1.json',
		JSON.stringify({ passed: false, built: 'shared-1.built-desktop.png', screenshots: [] })
	);
	await put(part.target, '<span>seeded</span>\n');
	git('add', '-A');
	git('commit', '-qm', 'seed');
	part.registered = git('rev-parse', 'HEAD');
	await put(part.target, '<span>haiku</span>\n');
	git('commit', '-qam', 'worker');
	part.checkpoint = git('rev-parse', 'HEAD');
	part.stages.push({
		...{ stage: 'tester', actor: 'harness part tester', result: 'fail', cause: 'contract' },
		...{ detail: 'label clipped 183x14', minutes: 1, costUsd: 0 }
	});
	build.judge = { rows: 'part-rows.json', hash: 'ab'.repeat(32), out: join(root, 'tested') };
	const task = { instructions: 'Build the Pill.', wantedContract: { responsibility: 'Pill' } };
	const sort: FailureSort = {
		...{ rule: 'Spent 7', kind: 'real', action: 'escalate' },
		why: 'real rows still fail after both coder turns'
	};
	return { root, item: 'zv81my49pj', build, plan, part, task, sort };
}

beforeEach(async () => {
	root = await createTempDirectory('build-handoff-');
	git('init', '-q');
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('handing a failed part to the failure doctor', () => {
	test('keeps the crop, the built picture, the verdict, the brief and the worker diff', async () => {
		const request = await failedPill();
		await put('harness.build.json', JSON.stringify({ failureDoctor: '4rmvc7hszr' }));
		const calls: string[][] = [];
		const env = { HARNESS_BUILD_EVIDENCE_DIR: join(root, 'evidence') };
		const sent = await handOffPart(request, { env, call: async (args) => void calls.push(args) });
		expect(sent.doctor).toBe('4rmvc7hszr');
		expect(sent.evidence).toBe(join(root, 'evidence', 'zv81my49pj', 'shared-1'));
		expect((await readdir(sent.evidence)).sort()).toEqual([
			...['brief.md', 'built.png', 'contract.json', 'design.png'],
			...['failure.json', 'verdict.json', 'worker.diff']
		]);
		const read = (name: string) => readFile(join(sent.evidence, name), 'utf8');
		expect(await read('worker.diff')).toContain('+<span>haiku</span>');
		expect(await read('brief.md')).toBe('Build the Pill.');
		expect(JSON.parse(await read('failure.json'))).toMatchObject({
			item: 'zv81my49pj',
			component: 'Pill',
			stages: [{ detail: 'label clipped 183x14' }]
		});
		expect(calls).toHaveLength(1);
		expect(calls[0].slice(0, 2)).toEqual(['alert', '4rmvc7hszr']);
		expect(calls[0][2]).toContain('zv81my49pj Pill');
		expect(calls[0][2]).toContain(sent.evidence);
		expect(calls[0][2]).toContain('label clipped 183x14');
		expect(calls[0][2]).toMatch(/ \| harness info build-rules \(Spent 7, real: real rows .*\)$/);
		expect(calls[0]).toContain('--peer');
	});

	test('writes the evidence but alerts nobody without a doctor or in a MOCK run', async () => {
		const request = await failedPill();
		const calls: string[][] = [];
		const call = async (args: string[]) => void calls.push(args);
		const env = { HARNESS_BUILD_EVIDENCE_DIR: join(root, 'evidence') };
		expect((await handOffPart(request, { env, call })).doctor).toBeUndefined();
		await put('harness.build.json', JSON.stringify({ failureDoctor: '4rmvc7hszr' }));
		const mock = { ...env, HARNESS_BUILD_MOCK_RUNNER: '1' };
		expect((await handOffPart(request, { env: mock, call })).doctor).toBeUndefined();
		expect(calls).toEqual([]);
	});

	test('records a note on the doctor item when no session takes the alert', async () => {
		const request = await failedPill();
		await put('harness.build.json', JSON.stringify({ failureDoctor: '4rmvc7hszr' }));
		const calls: string[] = [];
		const call = async (args: string[]) => {
			calls.push(args[0]);
			if (args[0] === 'alert') throw new Error('no session');
		};
		const env = { HARNESS_BUILD_EVIDENCE_DIR: join(root, 'evidence') };
		await handOffPart(request, { env, call });
		expect(calls).toEqual(['alert', 'note']);
	});
});

describe('a split or variant request', () => {
	test('keeps the evidence of a split or variant request and alerts nobody', async () => {
		const request = await failedPill();
		await put('harness.build.json', JSON.stringify({ failureDoctor: '4rmvc7hszr' }));
		const calls: string[][] = [];
		const env = { HARNESS_BUILD_EVIDENCE_DIR: join(root, 'evidence') };
		for (const action of ['split', 'variant-request'] as const) {
			const sent = await handOffPart(
				{ ...request, sort: { ...request.sort, action } },
				{ env, call: async (args) => void calls.push(args) }
			);
			expect(sent.doctor).toBeUndefined();
			const kept = await readFile(join(sent.evidence, 'failure.json'), 'utf8');
			expect(JSON.parse(kept).sort.action).toBe(action);
		}
		expect(calls).toEqual([]);
	});
});
