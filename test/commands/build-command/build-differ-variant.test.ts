import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handOffPart } from '../../../src/commands/development-tooling/build-command/buildFailureHandoff';
import { sortFailure } from '../../../src/commands/development-tooling/build-command/buildFailureSort';
import type { FailureSort } from '../../../src/commands/development-tooling/build-command/buildFailureSort.types';
import { reusedArgv } from '../../../src/commands/development-tooling/build-command/buildOwnRows';
import { taskCheck } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import type {
	BuildPart,
	TaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { runListedBuild } from '../../../src/commands/development-tooling/build-command/componentRegistryRun';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';
import { layoutFiles } from './buildLayoutFixture';
import { fakePorts } from './buildTaskFixture';
import {
	fakeRegistry,
	me,
	registryBuild,
	registryPlanFixture,
	registryRow
} from './componentRegistryFixture';

beforeEach(() => void vi.stubEnv('HARNESS_BUILD_MOCK', '1'));
afterEach(() => void vi.unstubAllEnvs());

const pin = { branch: 'build/integration-4dec', commit: 'c0de10' };
const existing = () => [
	registryRow('PageHeader', 'bgpgkd', pin),
	registryRow('StatusChip', 'xy6k6y', pin)
];
const chipDiffers = {
	passed: false,
	detail: 'e77 [style] expected: padding 4px 10px; seen: padding 6px 12px'
};

function frameBuildFixture() {
	const framePart: BuildPart = {
		name: 'Content card frame',
		kind: 'component',
		component: 'CardFrame',
		description: 'Card frame',
		target: `${layoutFiles}/CardFrame.svelte`,
		test: 'packages/hub/test/components/shared-primitives/card-frame.hub-settings-home-page.test.ts',
		task: 'build-rw1amkw9k8-card-frame',
		uses: [],
		reused: false,
		action: 'edit',
		extended: 'HubSettingsHomePage',
		registry: { mark: 'reuse-existing', state: 'reuse', owner: 'vsg883' },
		stages: []
	};
	const panelPart: BuildPart = {
		...framePart,
		name: 'Signed-in account panel',
		component: 'SignedInAccountPanel',
		target: `${layoutFiles}/SignedInAccountPanel.svelte`,
		uses: ['Content card frame'],
		...{ action: undefined, extended: undefined, registry: undefined }
	};
	const build = {
		plan: 'output/build-plans/HubSettingsHomePage/run-5Py6KU',
		target: 'packages/hub/src/routes/settings/+page.svelte',
		...{ codeModel: 'claude-haiku-5-5', intelligence: 'medium' as const },
		...{ feature: 'build-rw1amkw9k8', worker: 'build-rw1amkw9k8', parts: [framePart, panelPart] }
	} as unknown as TaskBuild;
	return { framePart, build };
}

function frameJudgeTools() {
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({
			example: { appearance: 'card' },
			examples: { HubSettingsHomePage: { appearance: 'row' } },
			html: (p: { appearance?: string }) => ({
				head: '',
				body: `<div class="${p.appearance}"></div>`
			})
		}),
		snippet: (html: string) => html,
		styles: async () => ''
	};
	const page = {
		look: async () => ({
			rows: [],
			values: [],
			built: [0, 0, 696, 30],
			root: { width: 696, height: 30, padding: [16, 20, 16, 20] },
			texts: []
		})
	};
	return { renderer, page } as unknown as PartTools;
}

async function runCompatVariantBuild(root: string) {
	const sorts: FailureSort[] = [];
	const trackerCalls: string[][] = [];
	const plan = registryPlanFixture(me);
	const fake = fakePorts((m) =>
		m === 'hub.StatusChip' ? { status: 'failed', checkPassed: false, turns: 1 } : {}
	);
	const marked = await registryBuild({ rows: existing(), start: false });
	const markedChip = marked.part('StatusChip');
	const fixed = { rows: 'plan/part-rows.json', hash: 'ab12', out: '/tested' };
	const names = ['Page header', ...[...plan.main, ...plan.shared].map((part) => part.name)];
	const rowsJson = JSON.stringify({ parts: names.map((part) => ({ part, rows: [] })), page: [] });
	const ports = {
		...fake.ports,
		judge: async () => fixed,
		judgeExisting: async (_: unknown, part: BuildPart) =>
			part.component === 'StatusChip' ? chipDiffers : { passed: true, detail: '' },
		change: async () => ({
			cause: 'compat' as const,
			detail: 'new prop "tone" is required',
			ran: []
		}),
		handoff: async (input: Parameters<NonNullable<typeof fake.ports.handoff>>[0]) => {
			sorts.push(input.sort);
			const env = { HARNESS_BUILD_EVIDENCE_DIR: root };
			return handOffPart(
				{ ...input, root },
				{ env, call: async (a) => (trackerCalls.push(a), '') }
			);
		},
		source: async (p: string) => (p === fixed.rows ? rowsJson : fake.ports.source(p)),
		registry: fakeRegistry(existing()).as(me)
	};
	await runListedBuild(marked.result, { ...plan, name: me }, ports, async () => undefined);
	return { marked, markedChip, sorts, trackerCalls, fake };
}

describe('automatic additive extension for a differing reused leaf component (#907)', () => {
	test('extends a differing reuse-existing leaf component and publishes the updated pin', async () => {
		const built = await registryBuild({
			rows: existing(),
			judged: (part) =>
				part.component === 'StatusChip' ? chipDiffers : { passed: true, detail: '' }
		});
		expect(built.result.status).toBe('built');
		expect(built.part('StatusChip')).toMatchObject({
			action: 'edit',
			extended: me,
			test: 'packages/hub/test/components/shared-primitives/status-chip.hub-lists-page.test.ts'
		});
		expect(built.modelCalls('StatusChip')).toHaveLength(2);
		expect(built.list.calls).toContain('passed StatusChip f00d');
	});
});

describe('variant-request routing with no failure-doctor hand-off (#907)', () => {
	test('compat refusal on an extended shared component routes to variant-request without a doctor item', async () => {
		await withTempDir('variant-compat-', async (root) => {
			const { marked, markedChip, sorts, trackerCalls, fake } = await runCompatVariantBuild(root);
			expect(marked.result.status).toBe('build-blocked');
			expect(sorts).toMatchObject([{ kind: 'reuse', action: 'variant-request' }]);
			expect(markedChip.registry).toMatchObject({ state: 'differs' });
			expect(markedChip.handoff?.doctor).toBeUndefined();
			expect(trackerCalls).toEqual([]);
			expect(fake.notes.join('\n')).toContain('variant request for');
		});
	});

	test('0-turn failure or unextendable differing component becomes a variant-request without doctor hand-off', () => {
		const fail = (stage: 'tester' | 'code', cause: 'differs' | 'compat' | 'code', detail: string) =>
			Object.assign(
				{ stage, actor: 'harness', result: 'fail' as const, cause, detail, minutes: 0, costUsd: 0 },
				stage === 'code' ? { turns: 1 } : {}
			);
		const differsRow = fail('tester', 'differs', chipDiffers.detail);
		const base = { kind: 'component' as const, controls: [] };
		const want = { rule: 'Spent 8', kind: 'reuse', action: 'variant-request' };
		expect(sortFailure({ ...base, candidate: false, stages: [differsRow] })).toMatchObject(want);
		expect(
			sortFailure({
				...base,
				candidate: true,
				stages: [
					differsRow,
					fail('code', 'code', 'worker failed'),
					fail('tester', 'compat', 'lost')
				]
			})
		).toMatchObject(want);
	});
});

describe('extended children-slot frames keep own-rows judging (#907, CardFrame rw1amkw9k8)', () => {
	test('reusedArgv keeps --reused on an extended shared part and frameSlot leaves parent content out', async () => {
		const { framePart, build } = frameBuildFixture();
		expect(reusedArgv(build, framePart)).toEqual([
			'--reused',
			JSON.stringify(['Signed-in account panel'])
		]);
		const check = taskCheck(build, framePart, { rows: 'rows.json', hash: 'ab12', out: '/tested' });
		expect(check.argv.join(' ')).toContain('--reused');
		const at = { x: 252, y: 96, width: 696, height: 68 };
		const content = [
			{ id: 'e44', kind: 'text', value: 'Daniel Fugere', box: at },
			{ id: 'e47', kind: 'control', role: 'button', value: 'Sign out', box: at }
		];
		const rows = {
			...{ part: 'Content card frame', box: at, rows: content, picture: 'shared-0.png' },
			style: { id: 'e42', width: 696, height: 68, padding: [16, 20, 16, 20] }
		};
		const report = await judgePart(
			{
				...{ repo: '.', kind: 'component', target: framePart.target, out: '.', stem: 'shared-0' },
				...{ rows, picture: { crop: '/no/crop.png', must: true }, pageName: 'HubSettingsHomePage' },
				reused: [{ part: 'Signed-in account panel', box: at, rows: content }],
				frameSlot: true
			} as never,
			frameJudgeTools()
		);
		expect(report.verdict).toBe('pass');
		expect(report.rows).toBe(0);
	});
});
