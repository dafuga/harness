import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	readWiringFiles,
	writeWiringFiles
} from '../src/commands/development-tooling/factory-command/UIPlanFactory/wiringFiles';

const contract = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';
const step = 'output/built-factories/PlansFactory/steps/read-plans/read-plans.ts';
const planPath = 'output/build-plans/hub/PlansPage/plan.json';
const sha = /^[a-f0-9]{64}$/;
let root = '';
const text = (path: string) => readFileSync(join(root, path), 'utf8');
function put(path: string, value: string) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), value);
}
const readPlans = (path?: string) => {
	const { factories, earlier } = readWiringFiles(root, {
		page: 'PlansPage',
		...(path ? { planPath: path } : {})
	});
	const plans = factories.find((factory) => factory.name === 'PlansFactory')!;
	return { factories, earlier, plans, step: plans.steps.find(({ id }) => id === 'read-plans')! };
};

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'wiring-files-'));
	const paths = [
		contract,
		'designs/factories/PlansFactory/factory.json',
		'output/built-factories/PlansFactory/steps'
	];
	for (const path of paths)
		cpSync(join(process.cwd(), path), join(root, path), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("only the page's own factories are read, with ports and current hashes", () => {
	const { factories, plans, step: read, earlier } = readPlans();
	const own = JSON.parse(text(contract)).pages.plans.own;
	expect(factories.map((factory) => factory.name)).toEqual([...own.a, ...own.s]);
	expect(plans.designed).toBe(true);
	expect(read).toMatchObject({ inputs: ['authorized-plans'], outputs: ['plans-with-progress'] });
	expect(read.owner).toMatchObject({ module: step, moduleSha256: expect.stringMatching(sha) });
	expect(factories.find((factory) => factory.name === 'PlansServerFactory')).toEqual({
		name: 'PlansServerFactory',
		designed: false,
		steps: []
	});
	expect(earlier).toEqual([]);
});

test('changed step code gets another hash, and a step that is not built has none', () => {
	const before = readPlans().step.owner!.moduleSha256;
	put(step, text(step) + '\n// changed\n');
	const after = readPlans().step.owner!.moduleSha256;
	expect(after).toMatch(sha);
	expect(after).not.toBe(before);
	rmSync(join(root, step));
	expect(readPlans().step.owner).toBeNull();
});

test('earlier bindings come from the plan, and an unknown page is refused', () => {
	put(planPath, JSON.stringify({ name: 'PlansPage', pageBindings: [{ prop: 'open' }] }));
	expect(readPlans(planPath).earlier).toEqual([{ prop: 'open' }]);
	expect(() => readWiringFiles(root, { page: 'NoSuchPage' })).toThrow('lists no page NoSuchPage');
	expect(() => readWiringFiles(root, { page: 'PlansPage', planPath: '../plan.json' })).toThrow();
});

test('wiring is written beside the plan, never into it, and never with open issues', () => {
	const plan = JSON.stringify({ name: 'PlansPage' });
	put(planPath, plan);
	const wiring = {
		version: 1,
		target: 'PlansPage',
		inventory: [],
		bindings: [],
		states: [],
		issues: []
	};
	const request = { page: 'PlansPage', planPath, wiring };
	const path = 'output/build-plans/hub/PlansPage/ui-wiring.json';
	expect(() =>
		writeWiringFiles(root, { ...request, wiring: { ...wiring, issues: ['Unmapped'] } })
	).toThrow('open issues');
	expect(() => writeWiringFiles(root, { ...request, page: 'HomePage' })).toThrow('another page');
	expect(existsSync(join(root, path))).toBe(false);
	expect(writeWiringFiles(root, request)).toEqual({ path });
	expect(JSON.parse(text(path))).toEqual(wiring);
	expect(text(planPath)).toBe(plan);
});

test.each(['HomePage', 'ProjectsPage', 'SettingsPage', 'SignInPage', 'SchedulesPage', 'VaultPage'])(
	'%s has factories of its own to bind',
	(page) => {
		const { factories } = readWiringFiles(process.cwd(), { page });
		expect(factories.length).toBeGreaterThan(0);
		expect(factories.filter((factory) => !factory.steps.length)).toEqual([]);
	}
);
