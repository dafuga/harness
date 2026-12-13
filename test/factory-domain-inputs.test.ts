import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
	domainFactoryGoal,
	domainFactoryInput,
	domainFactoryInputs
} from '../src/commands/development-tooling/factory-command/domainFactoryInputs';
import {
	domainFactoryStages,
	domainPlanPngPaths,
	runDomainFactory
} from '../src/commands/development-tooling/factory-command/domainFactoryRunner';

const root = process.cwd();
const domains = [
	'Tasks',
	'Reminders',
	'Agents',
	'Projects',
	'Plans',
	'Scheduled',
	'NeedsYou',
	'Vault',
	'Settings',
	'Status',
	'Explorer'
];

function citedFile(citation: string): string {
	return citation.split(':')[0] ?? citation;
}

it('declares exactly one backend factory per domain and no page factory', () => {
	expect(domainFactoryInputs.map((d) => d.domain)).toEqual(domains);
	for (const input of domainFactoryInputs) {
		expect(input.factory).toBe(`${input.domain}Factory`);
		expect(input.factory).not.toContain('Page');
		expect(new Set(input.steps.map((s) => s.id)).size).toBe(input.steps.length);
	}
});

it('grounds every step in a real server handler and client file, with a mock mode', () => {
	for (const input of domainFactoryInputs) {
		for (const consumer of input.consumers)
			expect(existsSync(join(root, consumer)), consumer).toBe(true);
		for (const step of input.steps) {
			expect(existsSync(join(root, citedFile(step.client))), step.client).toBe(true);
			if (!step.server.startsWith('client ')) {
				const [file, symbol] = step.server.split(':');
				expect(existsSync(join(root, file ?? '')), step.server).toBe(true);
				if (symbol) expect(readFileSync(join(root, file ?? ''), 'utf8')).toContain(symbol);
			}
			expect(['fixture', 'local-fake', 'noop']).toContain(step.mock);
			if (step.apiRequest !== 'local only')
				expect(step.apiRequest).toMatch(/^(GET|POST|PUT|PATCH|DELETE) \/api\/\S+$/);
		}
	}
});

it('uses only declared API paths that a real handler or client names', () => {
	const serverText = readFileSync(
		join(root, 'packages/hub/src/routes/api/hub-home/homePolicy.ts'),
		'utf8'
	);
	expect(serverText).toContain("'/api/hub-home'");
	const expected = new Set([
		'GET /api/hub-home',
		'POST /api/hub-home/chat',
		'POST /api/hub-home/agents',
		'GET /api/hub-home/chat',
		'GET /api/hub-personal',
		'POST /api/hub-personal',
		'GET /api/tracker-overview',
		'GET /api/auth/status',
		'POST /api/auth/google',
		'POST /api/auth/email/start',
		'POST /api/auth/email/verify',
		'POST /api/auth/logout',
		'GET /api/account/devices',
		'POST /api/account/devices',
		'GET /api/remote/hosts'
	]);
	for (const input of domainFactoryInputs)
		for (const step of input.steps) {
			if (step.apiRequest === 'local only') continue;
			if (step.apiRequest.includes('/api/projects')) continue;
			expect(expected.has(step.apiRequest), step.apiRequest).toBe(true);
		}
});

it('builds the exact-step design goal and the pinned Ember stage sequence', () => {
	const tasks = domainFactoryInput('Tasks');
	const goal = domainFactoryGoal(tasks);
	for (const step of tasks.steps)
		expect(goal).toContain(`${step.id} port ${step.port} ${step.apiRequest}`);
	expect(goal).toContain('Declare no outside actions');
	const stages = domainFactoryStages(tasks, { designCommit: 'abc123', planCommit: 'def456' });
	expect(stages.map((s) => s.stage)).toEqual([
		'design',
		'approve-design',
		'plan',
		'approve-plan',
		'build'
	]);
	expect(stages[0]?.argv.join(' ')).toContain('--model muse-ember-1.1');
	expect(stages[0]?.argv.join(' ')).toContain('--max-model muse-ember-1.1');
	expect(stages.at(-1)?.argv.join(' ')).toContain('--no-publish');
	expect(domainPlanPngPaths('TasksFactory')).toEqual({
		desktop: 'output/build-plans/factories/TasksFactory/plan-table.png',
		phone: 'output/build-plans/factories/TasksFactory/plan-table.phone.png',
		planJson: 'output/build-plans/factories/TasksFactory/plan.json'
	});
});

it('runs dry by default and reports plan PNG paths before build when executing', async () => {
	const dry = await runDomainFactory('Vault', { root, onProgress: () => undefined });
	expect(dry.steps.every((s) => s.status === 'dry-run')).toBe(true);
	const seen: string[] = [];
	const calls: string[][] = [];
	const receipt = await runDomainFactory('Tasks', {
		root,
		execute: true,
		onProgress: (line) => seen.push(line),
		exec: async (argv) => {
			calls.push(argv);
			return JSON.stringify({ ask: { commit: 'deadbeef' } });
		}
	});
	expect(receipt.steps.map((s) => s.stage)).toEqual([
		'design',
		'approve-design',
		'plan',
		'approve-plan',
		'build'
	]);
	expect(receipt.planPngs?.desktop).toContain('TasksFactory/plan-table.png');
	const pngAt = seen.findIndex((l) => l.startsWith('plan PNGs:'));
	const buildAt = seen.findIndex((l) => l.startsWith('build:'));
	expect(pngAt).toBeGreaterThan(-1);
	expect(buildAt).toBeGreaterThan(pngAt);
	expect(calls).toHaveLength(5);
});
