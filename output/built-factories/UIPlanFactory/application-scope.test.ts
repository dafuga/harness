import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import { runInputs } from '../../../src/commands/development-tooling/factory-command/registerFactoryRun';
import spec from '../../../designs/factories/UIPlanFactory/factory.json';

const scope = {
	page: 'Vault',
	appRoot: 'packages/hub/src',
	routePath: 'packages/hub/src/routes/+page.svelte',
	entryPath: 'packages/hub/src/components/projects-sessions/HubHome.svelte',
	targetPaths: [
		'packages/hub/src/components/projects-sessions/VaultView.svelte',
		'packages/hub/src/components/projects-sessions/VaultRequests.svelte',
		'packages/hub/src/components/projects-sessions/VaultChief.svelte'
	],
	mount:
		'Use HubHome through HubPersonalWorkspace / HubPagesShell onOpenVault for sidebar, rail and More. Preserve shared caller APIs.',
	dataNeeds:
		'Only explicitly authorized pending-request summaries with requesting agent, task and status. Missing summaries mean unavailable or empty. Sheet values are examples only.',
	actions: [
		'Back to Home',
		'Pending/History selection',
		'Review opens existing native Vault handoff only when available. Approval stays on the phone.',
		'Use existing floating Chief'
	],
	gaps: [
		'Web has no authorized summary source or request details. Native launcher and badge count only.'
	]
};
const dataKey = 'infer-data output: non-visual data and behaviour needs';
const sectionsKey = 'plan-sections output: page main sections';
const sharedKey = 'plan-shared output: shared components';
const app = mkdtempSync(join(tmpdir(), 'ui-plan-scope-'));
const libraryPath = scope.appRoot + '/built/components/shared-primitives/CardFrame.svelte';
const shared = {
	name: 'CardFrame',
	path: libraryPath,
	componentName: 'CardFrame',
	sharedLibraryPath: libraryPath,
	content: 'Frame'
};
const sections = scope.targetPaths.map((path, i) => ({
	id: 'part-' + i,
	title: 'Section ' + i,
	content: 'Use authorized summaries only.',
	path,
	componentName: path.split('/').pop()!.slice(0, -7),
	sharedDependencies: ['CardFrame']
}));

function write(file: string, text: string) {
	const path = join(app, file);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}
beforeAll(() => {
	write(
		scope.routePath,
		'<script>import HubHome from "../components/projects-sessions/HubHome.svelte";</script><HubHome />'
	);
	write(scope.entryPath, '<main>Home</main>');
	write(libraryPath, '<article />');
	symlinkSync('projects-sessions', join(app, scope.appRoot, 'components/link'));
	const git = (...args: string[]) => execFileSync('git', args, { cwd: app, stdio: 'ignore' });
	git('init', '-q');
	git('add', 'packages');
	git(
		'-c',
		'user.name=Fixture',
		'-c',
		'user.email=test@example.invalid',
		'-c',
		'commit.gpgSign=false',
		'commit',
		'-qm',
		'fixture'
	);
	write('inputs.json', JSON.stringify({ applicationScope: scope, pageExists: true }));
	write(
		'plan.json',
		JSON.stringify({
			...spec,
			flows: [{ name: 'probe', steps: ['infer-data', 'plan-sections', 'plan-shared', 'save-plan'] }]
		})
	);
});
afterAll(() => rmSync(app, { recursive: true, force: true }));

async function probe(
	overrides: Record<string, unknown> = {},
	replies: Record<string, unknown> = {}
) {
	const prompts: Record<string, string> = {};
	const files: Record<string, string> = {};
	const inputs = {
		...runInputs({ inputs: join(app, 'inputs.json') }),
		'target name': 'Vault',
		'validated target name': 'Vault',
		'DOM element inventory': [{ tag: 'article', text: 'Example only' }],
		'artboard context': { name: 'synthetic' },
		'rework feedback': 'Keep phone approval.',
		'shared library index': [shared],
		'repo modules index': [],
		'other build plans': [],
		'change-fit classification per part': 'CardFrame: reuse',
		unrelated: 'DO-NOT-INCLUDE',
		...overrides
	};
	const answers: Record<string, unknown> = {
		'infer-data': { [dataKey]: scope.dataNeeds },
		'plan-sections': { [sectionsKey]: sections },
		'plan-shared': { [sharedKey]: [shared] },
		...replies
	};
	const receipt = await runFactory('UIPlanFactory', {
		root: app,
		stepsDir: resolve('output/built-factories/UIPlanFactory/steps'),
		planPath: join(app, 'plan.json'),
		flow: 'probe',
		outDir: join(app, 'out'),
		inputs,
		modelCaller: async (req) => {
			prompts[req.stepId] = req.prompt;
			return { model: req.model, costUsd: 0, data: answers[req.stepId] };
		},
		outsideAdapter: async (_family, _action, req) => {
			files[String(req.path).split('/').pop()!] = String(req.content);
			return { ok: true };
		}
	});
	return { receipt, prompts, files };
}

test('caller scope reaches filtered inference and section prompts and survives plan serialization', async () => {
	const { receipt, prompts, files } = await probe();
	expect(receipt.status, JSON.stringify(receipt.steps)).toBe('passed');
	for (const id of ['infer-data', 'plan-sections']) {
		expect(prompts[id], 'separate application scope').toContain(JSON.stringify(scope));
		expect(prompts[id]).not.toContain('DO-NOT-INCLUDE');
		const facts = JSON.parse(prompts[id].split('\n\nFacts:\n').at(-1)!);
		expect(facts['DOM element inventory']).toEqual([{ tag: 'article', text: 'Example only' }]);
	}
	expect(prompts['plan-shared']).toContain(scope.entryPath);
	expect(JSON.parse(files['plan.json'])).toMatchObject({
		applicationScope: scope,
		dataNeeds: scope.dataNeeds
	});
});

test.each([
	{ page: 'Other' },
	{ routePath: scope.appRoot + '/routes/vault/+page.svelte' },
	{ entryPath: scope.entryPath.replace('HubHome', 'Missing') },
	{ targetPaths: ['src/lib/components/Vault.svelte'] },
	{ targetPaths: [scope.entryPath] },
	{ targetPaths: [scope.appRoot + '/components/link/Vault.svelte'] },
	{ targetPaths: [scope.appRoot + '/../outside.svelte'] },
	{ targetPaths: [scope.targetPaths[0], scope.targetPaths[0]] },
	{ approved: true }
])('invalid application scope refused before planning %j', async (patch) => {
	await expect(probe({ applicationScope: { ...scope, ...patch } })).rejects.toThrow(
		/applicationScope/
	);
});

test.each([
	['infer-data', { [dataKey]: 'Project, account identity and global shell navigation.' }],
	[
		'plan-sections',
		{
			[sectionsKey]: [
				{ ...sections[0], path: 'src/lib/components/VaultView.svelte' },
				...sections.slice(1)
			]
		}
	],
	[
		'plan-sections',
		{ [sectionsKey]: [{ ...sections[0], componentName: 'Other' }, ...sections.slice(1)] }
	],
	['plan-sections', { [sectionsKey]: sections.slice(1) }],
	['plan-shared', { [sharedKey]: [{ ...shared, path: scope.targetPaths[1] }] }]
] as const)('reject unrelated %s result before save', async (id, reply) => {
	const { receipt, files } = await probe({}, { [id]: reply });
	expect(receipt.stoppedAt).toBe(id);
	expect(receipt.steps.find((s) => s.stepId === id)).toMatchObject({
		errorCode: 'E_PLAN_SCOPE',
		attempts: 1
	});
	expect(files).toEqual({});
});

test('legacy inputs do not opt into a scope', async () => {
	const { receipt, files, prompts } = await probe(
		{ applicationScope: undefined },
		{ 'infer-data': { [dataKey]: 'Legacy fields.' } }
	);
	expect(receipt.status).toBe('passed');
	expect(prompts['infer-data']).not.toContain('applicationScope');
	expect(JSON.parse(files['plan.json'])).not.toHaveProperty('applicationScope');
});
