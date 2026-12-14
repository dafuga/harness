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
			if (step.proposal) {
				expect(step.server).toMatch(/^Proposed /);
				expect(step.client).toMatch(/^Proposed /);
				expect(step.mock).toBe('fixture');
				continue;
			}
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
			if (step.apiRequest === 'local only' || step.proposal) continue;
			if (step.apiRequest.includes('/api/projects')) continue;
			expect(expected.has(step.apiRequest), step.apiRequest).toBe(true);
		}
});

it('builds the exact-step design goal and the pinned Ember stage sequence', () => {
	const tasks = domainFactoryInput('Tasks');
	const goal = domainFactoryGoal(tasks);
	for (const step of tasks.steps)
		expect(goal).toContain(`${step.id} port ${step.port} ${step.apiRequest}`);
	expect(goal).toContain('Plan client and server together');
	const stages = domainFactoryStages(tasks, { item: 'item-123', designCommit: 'abc123', planCommit: 'def456' });
	expect(() => domainFactoryStages(tasks)).toThrow('Missing tracker item');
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
	const dry = await runDomainFactory('Vault', { root, item: 'item-123', onProgress: () => undefined });
	expect(dry.steps.every((s) => s.status === 'dry-run')).toBe(true);
	const seen: string[] = [];
	const calls: string[][] = [];
	const receipt = await runDomainFactory('ReadTasks', {
		root,
		item: 'item-123',
		execute: true,
		onProgress: (line) => seen.push(line),
		exec: async (argv) => {
			calls.push(argv);
			return JSON.stringify({ ask: { commit: 'deadbeef' } });
		}
	});
	expect(receipt.steps.map((s) => s.stage)).toEqual(['design', 'approve-design', 'plan']);
	expect(receipt.planPngs?.desktop).toContain('ReadTasks/plan-table.png');
	const pngAt = seen.findIndex((l) => l.startsWith('plan PNGs:'));
	const buildAt = seen.findIndex((l) => l.startsWith('build:'));
	expect(pngAt).toBeGreaterThan(-1);
	expect(buildAt).toBe(-1);
	expect(calls).toHaveLength(3);
});

it('proposes one callable factory per operation and leaves presentation and navigation to UI', async () => {
	const { operationPlans } =
		await import('../src/commands/development-tooling/factory-command/domainFactoryInputs');
	const tasks = operationPlans('TasksFactory');
	expect(tasks.map((f) => f.factory).sort()).toEqual([
		'ControlTask',
		'OpenTaskChat',
		'ReadTaskDetail',
		'ReadTasks'
	]);
	for (const domain of domainFactoryInputs) {
		const plans = operationPlans(domain.domain);
		expect(plans.length).toBeGreaterThan(0);
		for (const plan of plans) {
			expect(plan.steps).toHaveLength(1);
			expect(plan.steps[0].port).not.toBe('navigate');
			expect(plan.steps[0].apiRequest).not.toBe('local only');
			expect(plan.factory).not.toMatch(/^Present|^Filter|^Select/);
			expect(plan.summary).toContain('data module');
		}
	}
});

import { buildPlanSheetHtml } from '../src/commands/development-tooling/factory-command/factoryPlanSheet';
it('shows the proposed shared data module, HTTP path and bindings on operation sheets', () => {
	const html = buildPlanSheetHtml('ReadTasks', [
		{
			stepId: 'read-tasks',
			dependsOn: [],
			judgeRows: [],
			name: 'ReadTasks',
			contract: { responsibility: 'Read' }
		} as never
	]);
	for (const label of ['TasksData', 'GET /api/tasks', 'hub_tasks', 'HubTasksPage.svelte'])
		expect(html).toContain(label);
});

it('proposes owner-scoped TasksData endpoints without fetching home', async () => {
	const { operationPlans } =
		await import('../src/commands/development-tooling/factory-command/domainFactoryInputs');
	const tasks = operationPlans('Tasks');
	expect(tasks.map((op) => op.steps[0].apiRequest).sort()).toEqual([
		'GET /api/tasks',
		'GET /api/tasks/:id',
		'POST /api/tasks/:id/chat',
		'POST /api/tasks/:id/control'
	]);
	for (const op of tasks) {
		const goal = domainFactoryGoal(op);
		expect(goal).not.toMatch(/hub-home|snapshot|readHome/i);
		for (const term of ['TasksData', 'hub_tasks', 'owner', 'proposed'])
			expect(goal).toContain(term);
	}
});

import { operationPlans } from '../src/commands/development-tooling/factory-command/domainFactoryInputs';
it('proposes one answer operation for all choices and Other, matching the tracker transport', () => {
	const answers = operationPlans('NeedsYou').filter((p) => p.steps[0].id.startsWith('submit-'));
	expect(answers.map((p) => p.factory)).toEqual(['SubmitAnswer']);
	const goal = domainFactoryGoal(answers[0]);
	for (const term of 'POST /api/hub-home/chat|kind=answer|1-based|Other|confirmed|deploy|money|secret|answerRequest|2 to 4'.split(
		'|'
	))
		expect(goal).toContain(term);
	expect(goal).not.toContain('Submit the recommended');
});

it('replaces broad owner snapshot reads with dedicated owner-bound operation proposals', () => {
	const reads = domains
		.flatMap(operationPlans)
		.filter((p) => p.steps[0].apiRequest.startsWith('GET '));
	for (const p of reads) {
		const step = p.steps[0];
		expect(step.apiRequest).not.toMatch(/^GET \/api\/(hub-home|tracker-overview|hub-personal)$/);
		expect(step.inputs).not.toContain('snapshot');
		if (step.proposal) expect(domainFactoryGoal(p)).toContain(p.domain + 'Data directly queries');
	}
	for (const name of 'ReadOpenAsks ReadReminders ReadPlans ReadQuota ReadAgents ReadRequests ReadScheduled'.split(
		' '
	)) {
		const p = reads.find((r) => r.factory === name)!;
		expect(p.steps[0].proposal?.storage).toMatch(/D1 hub_/);
		expect(domainFactoryGoal(p)).toContain('d1:read');
	}
});

it('rejects an agent chat type label instead of the signed-in HTTP request', async () => {
	const { authOperationIssue } = await import('../src/commands/development-tooling/factory-command/domainSettingsFactoryInputs');
	expect(await authOperationIssue('OpenAgentChat', async input => ({request:{...input,kind:'HomeChatInput'}}))).toContain('/api/hub-home/chat');
	expect(await authOperationIssue('OpenAgentChat', async input => ({request:{method:'POST',path:'/api/hub-home/chat',body:{...input,kind:'message',question:null}}}))).toBeUndefined();
});
