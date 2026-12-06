import { describe, expect, test, vi } from 'vitest';
import { isOwnerPageLive } from '../../../src/commands/development-tooling/build-command/componentRegistryLive';
import {
	markSharedParts,
	withPlanMarks
} from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import { runListedBuild } from '../../../src/commands/development-tooling/build-command/componentRegistryRun';
import { layoutRow } from './buildLayoutFixture';
import { fakePorts, receiptFixture } from './buildTaskFixture';
import {
	fakeRegistry,
	hub,
	me,
	plannedRow,
	registryBuild,
	registryPlanFixture,
	registryRow
} from './componentRegistryFixture';

const execFor =
	(checkCode: number, open: unknown[], runs: unknown[] = []) =>
	async (args: string[]) => {
		if (args[0] === 'check') return { code: checkCode, stdout: JSON.stringify({ open }) };
		return { code: 0, stdout: JSON.stringify(runs) };
	};

const rows = () => [registryRow('PageHeader', 'bgpgkd'), plannedRow('StatusChip', 'HubHomePage')];

describe('isOwnerPageLive', () => {
	test('returns false when no open item or item is blocked/open without active runs', async () => {
		expect(await isOwnerPageLive('.', 'HubHomePage', execFor(0, []))).toBe(false);
		const blocked = { id: 't1', title: 'Build page: HubTasksPage', status: 'blocked' };
		expect(await isOwnerPageLive('.', 'HubTasksPage', execFor(5, [blocked]))).toBe(false);
		const open = { id: 't1', title: 'Build page: HubTasksPage', status: 'open' };
		expect(await isOwnerPageLive('.', 'HubTasksPage', execFor(5, [open], []))).toBe(false);
	});

	test('treats running, queued, verifying, and observed runs as live on in_progress or open', async () => {
		const active = { id: 't1', title: 'Build page: HubTasksPage', status: 'in_progress' };
		for (const state of ['running', 'queued', 'verifying', 'observed']) {
			const runs = [{ state: 'finished' }, { state }];
			expect(await isOwnerPageLive('.', 'HubTasksPage', execFor(5, [active], runs))).toBe(true);
		}
		const open = { id: 't1', title: 'Build page: HubTasksPage', status: 'open' };
		expect(
			await isOwnerPageLive('.', 'HubTasksPage', execFor(5, [open], [{ state: 'queued' }]))
		).toBe(true);
		expect(
			await isOwnerPageLive('.', 'HubTasksPage', execFor(5, [active], [{ state: 'finished' }]))
		).toBe(false);
	});

	test('handles ignored matches (exit 4) and errors safely', async () => {
		expect(await isOwnerPageLive('.', 'HubTasksPage', execFor(4, []))).toBe(false);
		expect(await isOwnerPageLive('.', 'HubTasksPage', execFor(1, []))).toBe(true);
	});
});

describe('reuse-planned with idle vs live owner', () => {
	test('builds once when owner is idle, records in registry and receipt, and both pages reuse', async () => {
		const list = fakeRegistry([registryRow('PageHeader', 'bgpgkd')], [], () => false);
		const home = await registryBuild({ list, page: 'HubHomePage', start: false });
		const built = await registryBuild({ list });
		expect(built.result.status).toBe('built');
		expect(built.worked().filter((name) => name === 'StatusChip')).toHaveLength(1);
		expect(built.part('StatusChip').registry).toMatchObject({
			...{ mark: 'reuse-planned', state: 'build', owner: me, published: true },
			...{ branch: 'build/integration-4dec', commit: 'ab12cd' }
		});
		expect(list.rows.find((row) => row.component === 'StatusChip')).toMatchObject({
			status: 'EXISTING',
			owner: me,
			commit: 'ab12cd'
		});
		expect(list.calls).toContain('passed StatusChip f00d');
		expect((await home.again()).status).toBe('built');
		expect(home.modelCalls('StatusChip')).toEqual([]);
		expect(home.part('StatusChip').registry).toMatchObject({ state: 'reuse', owner: me });
	});

	test('still waits when its owner page has a live run', async () => {
		const list = fakeRegistry(rows(), [], (owner) => owner === 'HubHomePage');
		const built = await registryBuild({ list });
		expect(built.part('StatusChip').registry).toMatchObject({
			mark: 'reuse-planned',
			state: 'wait',
			owner: 'HubHomePage'
		});
		expect(built.modelCalls('StatusChip')).toEqual([]);
		expect(built.result.status).toBe('build-blocked');
	});
});

describe('idle-owner takeover edge cases', () => {
	test('takeover page does not wait on itself when its remote ref is missing on continue', async () => {
		const list = fakeRegistry(rows(), [], (owner) => owner === me);
		const built = await registryBuild({ list, start: false });
		const chip = built.part('StatusChip');
		chip.registry = { ...chip.registry!, state: 'build', owner: me };
		list.rows.splice(
			list.rows.findIndex((row) => row.component === 'StatusChip'),
			1
		);
		expect((await built.again()).status).toBe('built');
		expect(built.part('StatusChip').registry).toMatchObject({ state: 'build', owner: me });
	});

	test('original new-shared proposer takes back ownership when previous takeover owner is idle', async () => {
		const list = fakeRegistry([registryRow('PageHeader', 'bgpgkd')], [], () => false);
		const home = await registryBuild({ list, page: 'HubHomePage', start: false });
		const row = list.rows.find((entry) => entry.component === 'StatusChip')!;
		Object.assign(row, { owner: 'HubTasksPage', status: 'FAIL' });
		expect((await home.again()).status).toBe('built');
		expect(home.part('StatusChip').registry).toMatchObject({
			state: 'build',
			owner: 'HubHomePage'
		});
	});

	test('skips takeover for backdrop layout parts and clears refusal for non-backdrop layout parts', async () => {
		const base = registryPlanFixture(me);
		const saved = {
			...base,
			layout: [
				layoutRow('Sidebar', 'Sidebar', { decision: 'reuse', backdrop: true }),
				layoutRow('PageHeader', 'Page header', { decision: 'reuse', usedBy: [me] })
			]
		};
		const initial = [plannedRow('Sidebar', 'HubHomePage'), plannedRow('PageHeader', 'HubHomePage')];
		const list = fakeRegistry(initial, [], () => false);
		const marks = await markSharedParts(list.as(me), saved, { page: me, package: hub });
		const plan = withPlanMarks(saved, marks);
		const receipt = receiptFixture(plan);
		const fake = fakePorts({});
		const rowsJson = JSON.stringify({ parts: [{ part: 'Page header', rows: [] }], page: [] });
		const ports = {
			...fake.ports,
			judge: async () => ({ rows: 'r', hash: 'ab12', out: '/t' }),
			source: async (path: string) => (path === 'r' ? rowsJson : fake.ports.source(path)),
			registry: list.as(me)
		};
		await runListedBuild(receipt, plan, ports, async () => undefined);
		const by = (name: string) => receipt.taskBuild!.parts.find((part) => part.component === name)!;
		expect(by('Sidebar').registry).toMatchObject({ state: 'wait', owner: 'HubHomePage' });
		expect(by('PageHeader').registry).toMatchObject({ state: 'build', owner: me, published: true });
		expect(by('PageHeader').refusal).toBeUndefined();
	});
});

describe('live receipt schema import order', () => {
	test('loads liveReceipt cleanly after componentRegistryRun, buildTracker, or buildFailureHandoff', async () => {
		const loaders = [
			() => import('../../../src/commands/development-tooling/build-command/componentRegistryRun'),
			() => import('../../../src/commands/development-tooling/build-command/buildTracker'),
			() => import('../../../src/commands/development-tooling/build-command/buildFailureHandoff')
		];
		for (const loadFirst of loaders) {
			vi.resetModules();
			await loadFirst();
			const { buildBranch } =
				await import('../../../src/commands/development-tooling/build-command/liveReceipt');
			expect(buildBranch('5ahf9w')).toBe('build/5ahf9w');
		}
	});
});
