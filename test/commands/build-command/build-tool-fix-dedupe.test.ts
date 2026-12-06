import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	handOffPart,
	toolFixTitle
} from '../../../src/commands/development-tooling/build-command/buildFailureHandoff';
import type { FailureSort } from '../../../src/commands/development-tooling/build-command/buildFailureSort.types';
import { withTempDir } from '../../support/temporary';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

function makeRequest(root: string, item: string, component: string, detail: string) {
	const plan = buildPlanFixture();
	const build = receiptFixture(plan).taskBuild!;
	const base = build.parts.find((row) => row.component === 'Pill')!;
	const part = {
		...base,
		component,
		stages: [
			{
				stage: detail.includes('worker failed') ? ('code' as const) : ('tester' as const),
				actor: 'harness part tester',
				result: 'fail' as const,
				cause: 'contract' as const,
				detail,
				minutes: 1,
				costUsd: 0
			}
		]
	};
	const sort: FailureSort = {
		rule: 'Spent 7',
		kind: 'real',
		action: 'escalate',
		why: 'real rows still fail after both coder turns'
	};
	return { root, item, build, plan, part, sort };
}

test('dedupes tool-fix items by root-cause failure signature across parts and builds', () =>
	withTempDir('build-tool-fix-dedupe-', async (root) => {
		const first = makeRequest(root, 'zv81my49pj', 'Pill', 'label clipped 183x14');
		const second = makeRequest(root, 'otherbuild99', 'ActionButton', 'label clipped 92x14');
		const different = makeRequest(
			root,
			'otherbuild99',
			'ActionButton',
			'worker failed: stopped at the 17 min part limit'
		);
		expect(toolFixTitle(first)).toBe(toolFixTitle(second));
		expect(toolFixTitle(first)).not.toBe(toolFixTitle(different));

		const env = { HARNESS_BUILD_EVIDENCE_DIR: join(root, 'evidence') };
		const open: { id: string; title: string; project: string }[] = [];
		const calls: string[][] = [];
		const call = async (args: string[]) => {
			calls.push(args);
			if (args[0] === 'check') return JSON.stringify({ open, ignored: [] });
			if (args[0] === 'add') {
				open.push({ id: 'tf1root001', title: args[1], project: 'harness' });
				return JSON.stringify({ id: 'tf1root001' });
			}
			return '';
		};
		expect((await handOffPart(first, { env, call })).doctor).toBe('tf1root001');
		expect((await handOffPart(second, { env, call })).doctor).toBe('tf1root001');
		expect(calls.filter((row) => row[0] === 'add')).toHaveLength(1);
		expect(calls.filter((row) => row[0] === 'unlaunch')).toEqual([
			['unlaunch', 'tf1root001', '--never']
		]);
		expect(calls.filter((row) => row[0] === 'note')).toHaveLength(2);
	}));

test('dedupes root causes that vary only by judge hash, part name, unit id, or absolute path', () =>
	withTempDir('build-tool-fix-dedupe-norm-', async (root) => {
		const judgedA = makeRequest(root, 'zv81my49pj', 'Pill', 'judge 8f3a12bc: label clipped 183x14');
		const judgedB = makeRequest(
			root,
			'otherbuild99',
			'ActionButton',
			'judge 9d4e56fa: label clipped 92x14'
		);
		expect(toolFixTitle(judgedA)).toBe(toolFixTitle(judgedB));

		const pathA = makeRequest(
			root,
			'zv81my49pj',
			'Sidebar',
			'The fixed rows in /Users/alice/worktree-a1b2/output/build-plans/PageA/rows.json name no part "Sidebar" (u_abc1234567).'
		);
		pathA.part.name = 'Sidebar';
		const pathB = makeRequest(
			root,
			'otherbuild99',
			'AddressField',
			'The fixed rows in /Users/bob/worktree-c3d4/output/build-plans/PageB/rows.json name no part "AddressField" (u_xyz9876543).'
		);
		pathB.part.name = 'AddressField';
		expect(toolFixTitle(pathA)).toBe(toolFixTitle(pathB));
	}));
