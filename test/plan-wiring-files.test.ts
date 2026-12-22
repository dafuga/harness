import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import { readWiring } from '../src/commands/development-tooling/factory-command/uiWiringProof';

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

const inventory = [
	{ tag: 'a', selector: '.tasks', attributes: { href: '#tasks' }, label: 'Tasks' },
	{
		tag: 'article',
		selector: '.plan',
		action: 'openPlan:p1',
		args: ['planId'],
		label: 'Open plan'
	},
	{ tag: 'button', selector: '.fold', action: 'fold:3', label: 'Show less' },
	{ tag: 'div', selector: '.count', field: 'planCount' }
];
const controls = () => readWiringFiles(root, { page: 'PlansPage', planPath, inventory }).controls;
const step1 = { factory: 'PlansFactory', step: 'read-plans' };

test('controls keep the names of the prototype, never its sample values', () => {
	const rows = controls();
	const pick = (label: string) => rows.find((entry) => entry.label === label);
	expect(pick('Open plan')).toMatchObject({ kind: 'action', name: 'openPlan', args: ['planId'] });
	expect(pick('Show less')).toMatchObject({ name: 'fold', args: [], list: null, route: null });
	expect(pick('planCount')).toMatchObject({ kind: 'field', name: 'planCount' });
	expect(new Set(rows.map(({ component, prop }) => component + prop)).size).toBe(rows.length);
	expect(rows.every(({ component }) => component.endsWith('.svelte'))).toBe(true);
	expect(() => readWiringFiles(root, { page: 'NoSuchPage' })).toThrow('lists no page NoSuchPage');
	expect(() => readWiringFiles(root, { page: 'PlansPage', planPath: '../plan.json' })).toThrow();
});

const choices: Record<string, object> = {
	'Open plan': { ...step1, port: 'authorized-plans' },
	'Show less': { factory: 'route', step: 'view', port: 'none' },
	planCount: { ...step1, port: 'plans-with-progress' }
};
const bindings = () =>
	controls().map((entry) => ({
		...entry,
		...(entry.route
			? { factory: 'route', step: entry.route, port: 'navigate', source: 'link' }
			: { ...choices[entry.label], source: 'ember' })
	}));
const wiringPath = 'output/build-plans/hub/PlansPage/ui-wiring.json';

test('wiring is written beside the plan and read back as earlier bindings', () => {
	const plan = JSON.stringify({ name: 'HarnessHub' });
	put(planPath, plan);
	const written = writeWiringFiles(root, { page: 'PlansPage', planPath, bindings: bindings() });
	expect(written.path).toBe(wiringPath);
	const saved = JSON.parse(text(wiringPath));
	expect(saved).toMatchObject({ target: 'HarnessHub', kind: 'page', issues: [] });
	const kinds = saved.bindings.map((entry: { kind: string }) => entry.kind);
	expect(kinds.toSorted()).toEqual(['action', 'field', 'route', 'route']);
	expect(text(planPath)).toBe(plan);
	const { earlier } = readWiringFiles(root, { page: 'PlansPage', planPath });
	expect(earlier).toEqual(written.bindings);
	expect(earlier).toContainEqual(
		expect.objectContaining({ label: 'Open plan', module: step, source: 'ember' })
	);
});

test('a step without code or a port that does not exist is never written', () => {
	put(planPath, '{}');
	const ready = bindings();
	const wrong = ready.map((entry) => ({ ...entry, port: 'no-such-port' }));
	expect(() => writeWiringFiles(root, { page: 'PlansPage', planPath, bindings: wrong })).toThrow();
	rmSync(join(root, step));
	expect(() => writeWiringFiles(root, { page: 'PlansPage', planPath, bindings: ready })).toThrow();
	expect(existsSync(join(root, wiringPath))).toBe(false);
});

test('the strict staleness check accepts committed wiring and refuses it once a module changed', () => {
	const plan = JSON.stringify({ name: 'HarnessHub' });
	put(planPath, plan);
	writeWiringFiles(root, { page: 'PlansPage', planPath, bindings: bindings() });
	const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
	git('init', '-q');
	git('add', '-A');
	const who = ['-c', 'user.name=t', '-c', 'user.email=t@example.test'];
	git(...who, 'commit', '-qm', 'wiring');
	const input = {
		name: 'HarnessHub',
		planCommit: git('rev-parse', 'HEAD').trim(),
		planPath,
		planSha256: createHash('sha256').update(plan).digest('hex'),
		wiringPath
	};
	expect(readWiring(root, input).bindings).toHaveLength(4);
	put(step, text(step) + '\n// changed\n');
	expect(() => readWiring(root, input)).toThrow('stale');
});

test.each(['HomePage', 'ProjectsPage', 'SettingsPage', 'SignInPage', 'SchedulesPage', 'VaultPage'])(
	'%s has factories of its own to bind',
	(page) => {
		const { factories } = readWiringFiles(process.cwd(), { page });
		expect(factories.length).toBeGreaterThan(0);
		expect(factories.filter((factory) => !factory.steps.length)).toEqual([]);
	}
);
