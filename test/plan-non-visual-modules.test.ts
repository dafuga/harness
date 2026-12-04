import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import { seedLayoutPages } from './support/build-plan-layout-fixture';
import { checkDesignPlan } from '../src/commands/development-tooling/build-command/checkDesignPlan';

const realModulesProvider = `#!/usr/bin/env bun
const raw = await Bun.stdin.text();
const msg = raw.trimStart().startsWith('{') ? JSON.parse(raw).message.content : [{ text: raw }];
const prompt = msg[0].text;
const model = process.argv[process.argv.indexOf('--model') + 1];
let output;
if (prompt.startsWith('Step 1.')) {
  const hasHomeClient = prompt.includes('packages/hub/src/components/projects-sessions/hubHomeClient.ts');
  const hasFilterHelper = prompt.includes('packages/shared/src/filterState.ts');
  output = {
    data: [
      {
        name: 'Hub home client',
        description: 'Fetches home dashboard snapshot and counts from the Hub API.',
        usedBy: ['Summary card'],
        repoPath: hasHomeClient ? 'packages/hub/src/components/projects-sessions/hubHomeClient.ts' : 'NEW',
        status: hasHomeClient ? 'exists' : 'new'
      },
      {
        name: 'Filter state helper',
        description: 'Tracks selected filter tab and filters visible items.',
        usedBy: ['Summary card'],
        repoPath: hasFilterHelper ? 'packages/shared/src/filterState.ts' : 'NEW',
        status: hasFilterHelper ? 'changes' : 'new'
      },
      {
        name: 'Create item action',
        description: 'Opens creation flow and submits a new record.',
        usedBy: ['Summary card'],
        repoPath: 'NEW',
        status: 'new'
      }
    ]
  };
} else if (prompt.startsWith('Step 2.')) {
  output = { sections: [{ name: 'Summary card', description: 'Needs you summary card.' }] };
} else if (prompt.startsWith('Step 3.')) {
  output = { components: [{ name: 'Status badge', description: 'Small status badge.', usedBy: ['HubHomePage'], decision: 'new', library: '' }] };
} else if (prompt.startsWith('Select rendered elements')) {
  const lines = prompt.split('\\n');
  const rows = JSON.parse(lines.find((s) => s.startsWith('Parts: ')).slice(7));
  const findId = (needle) => lines.find((s) => s.includes(needle))?.split('|')[0];
  output = { items: rows.map((r) => ({ name: r.name, ids: [findId(r.name === 'Summary card' ? '|section|' : '|3 need you|')] })) };
} else if (prompt.startsWith('Inspect each crop')) {
  const rows = JSON.parse(prompt.split('\\n').find((s) => s.startsWith('Rows: ')).slice(6));
  output = { items: rows.map((r) => ({ name: r.name, problem: 'none', reason: 'Clean crop.' })) };
} else { process.exit(4); }
console.log(JSON.stringify({ type: 'system', subtype: 'init', model }));
console.log(JSON.stringify({ type: 'result', structured_output: output, total_cost_usd: 0, modelUsage: { [model]: {} } }));
`;

type PlannedModule = {
	name: string;
	description: string;
	usedBy: string[];
	repoPath?: string;
	status: string;
};

async function seedRepoModules(root: string, git: (...args: string[]) => string) {
	const hubPath = 'packages/hub/src/components/projects-sessions/hubHomeClient.ts';
	const sharedPath = 'packages/shared/src/filterState.ts';
	await mkdir(join(root, 'packages/hub/src/components/projects-sessions'), { recursive: true });
	await mkdir(join(root, 'packages/shared/src'), { recursive: true });
	await writeFile(join(root, hubPath), 'export function loadHubHome() { return {}; }\n');
	await writeFile(
		join(root, sharedPath),
		'export function filterItems(xs: unknown[]) { return xs; }\n'
	);
	git('add', hubPath, sharedPath);
	git('commit', '-qm', 'seed hub and shared non-visual code modules');
	return { hubPath, sharedPath };
}

test(
	'plan maps non-visual code modules to real repo paths (packages/hub/src + packages/shared) or NEW with exists/changes/new status',
	() =>
		withTempRepo(async ({ root, git }) => {
			const { hubPath, sharedPath } = await seedRepoModules(root, git);
			const env = await seedLayoutPages(root, git);
			await writeFile(join(root, 'fixture-bin/claude'), realModulesProvider, { mode: 0o755 });
			const home = JSON.parse(
				(await runHarness(['plan', 'page', 'HubHomePage', '--json'], root, true, env)).stdout
			);
			const modules: PlannedModule[] = home.data ?? [];
			expect(modules.map((m) => [m.name, m.repoPath, m.status])).toEqual([
				['Hub home client', hubPath, 'exists'],
				['Filter state helper', sharedPath, 'changes'],
				['Create item action', 'NEW', 'new']
			]);
			const planTxt = await readFile(join(root, home.imageFolder, 'plan.txt'), 'utf8');
			expect(planTxt).toContain('Repo path');
			expect(planTxt).toContain(hubPath);
			expect(planTxt).toContain('exists');
		}),
	90000
);

test(
	'checker rejects Implied by design data-field lists and invalid repo paths when repo modules exist',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedRepoModules(root, git);
			const env = await seedLayoutPages(root, git);
			await writeFile(join(root, 'fixture-bin/claude'), realModulesProvider, { mode: 0o755 });
			const home = JSON.parse(
				(await runHarness(['plan', 'page', 'HubHomePage', '--json'], root, true, env)).stdout
			);
			const runDir = join(root, home.imageFolder);
			const tableText = (await readFile(join(runDir, 'plan.txt'), 'utf8')).trimEnd();
			const visual = JSON.parse(await readFile(join(runDir, 'visual-review.json'), 'utf8'));
			const rawFields = {
				...home,
				hasRepoModules: true,
				data: [
					{
						name: 'Task name',
						description: 'Title text',
						usedBy: ['Summary card'],
						status: 'Implied by design'
					},
					{
						name: 'Run time',
						description: 'Timestamp',
						usedBy: ['Summary card'],
						status: 'Implied by design'
					}
				]
			};
			await expect(checkDesignPlan(runDir, rawFields, tableText, visual)).rejects.toThrow(
				/non-visual module/i
			);
			const badPath = {
				...home,
				hasRepoModules: true,
				data: [
					{
						name: 'Missing store',
						description: 'Store',
						usedBy: ['Summary card'],
						repoPath: 'NEW',
						status: 'exists'
					}
				]
			};
			await expect(checkDesignPlan(runDir, badPath, tableText, visual)).rejects.toThrow(
				/repoPath|repo path/i
			);
		}),
	90000
);
