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

describe('handing an escalated part to a tool-fix tracker item', () => {
	test('keeps the crop, the built picture, the verdict, the brief and the worker diff', async () => {
		const request = await failedPill();
		const calls: string[][] = [];
		const env = { HARNESS_BUILD_EVIDENCE_DIR: join(root, 'evidence') };
		const call = async (args: string[]) => {
			calls.push(args);
			return args[0] === 'add' ? JSON.stringify({ id: 'tf1abc2def' }) : '';
		};
		const sent = await handOffPart(request, { env, call });
		expect(sent.doctor).toBe('tf1abc2def');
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
		// Exactly one tracker item, for the tool; its message is the note on that item.
		expect(calls.map((row) => row[0])).toEqual(['add', 'note']);
		const [add, note] = calls;
		expect(add).toEqual(expect.arrayContaining(['--project', 'harness']));
		expect(add[1]).toMatch(/^Tool fix/);
		expect(add[1]).toContain('zv81my49pj');
		expect(note.slice(0, 2)).toEqual(['note', 'tf1abc2def']);
		expect(note[2]).toContain('zv81my49pj: Pill');
		expect(note[2]).toContain('fix the build tool, not the page');
		expect(note[2]).toContain(sent.evidence);
		expect(note[2]).toContain('label clipped 183x14');
		expect(note[2]).toMatch(/ \| harness info build-rules \(Spent 7, real: real rows .*\)$/);
	});

	test('writes the evidence and opens no item for a split, variant or MOCK run', async () => {
		const request = await failedPill();
		const calls: string[][] = [];
		const call = async (args: string[]) => void calls.push(args);
		const env = { HARNESS_BUILD_EVIDENCE_DIR: join(root, 'evidence') };
		const split = { ...request, sort: { ...request.sort, action: 'split' as const } };
		expect((await handOffPart(split, { env, call })).doctor).toBeUndefined();
		const mock = { ...env, HARNESS_BUILD_MOCK_RUNNER: '1' };
		expect((await handOffPart(request, { env: mock, call })).doctor).toBeUndefined();
		expect(calls).toEqual([]);
	});

	test('keeps the one item when its note cannot be written, and opens no second', async () => {
		const request = await failedPill();
		const calls: string[] = [];
		const call = async (args: string[]) => {
			calls.push(args[0]);
			if (args[0] === 'add') return JSON.stringify({ id: 'tf1abc2def' });
			throw new Error('note refused');
		};
		const env = { HARNESS_BUILD_EVIDENCE_DIR: join(root, 'evidence') };
		expect((await handOffPart(request, { env, call })).doctor).toBe('tf1abc2def');
		expect(calls).toEqual(['add', 'note']);
	});
});

describe('a split or variant request', () => {
	test('keeps the evidence of a split or variant request and opens no item', async () => {
		const request = await failedPill();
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
