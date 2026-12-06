import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runHarness } from './cli';
import type { VaultRunSpec } from './build-plan-vault-dialogs.types';

export { vaultAddLoginRunData } from './build-plan-vault-dialogs-data';
export { vaultImportRunData } from './build-plan-vault-import-data';

const repoRoot = process.cwd();

const registryPrimitives = [
	{ component: 'DialogFrame', aliases: [] },
	{ component: 'CardFrame', aliases: ['ContentCardFrame'] },
	{ component: 'TextButton', aliases: ['ContinueButton', 'PrimaryActionButton'] },
	{ component: 'LabeledIconButton', aliases: [] },
	{ component: 'IconOnlyCloseButton', aliases: [] },
	{ component: 'LabelValuePair', aliases: ['LabelAndValuePair'] }
];

function visionStepsFor(names: string[]) {
	const steps: Record<string, unknown> = {};
	for (let i = 0; i < names.length; i += 5) {
		steps['vision-check-0-' + i] = {
			items: names
				.slice(i, i + 5)
				.map((name) => ({ name, problem: 'none', reason: 'Visible design content' }))
		};
	}
	return steps;
}

async function seedLibraryAndRepoModule(root: string, git: (...args: string[]) => string) {
	const dir = join(root, 'packages/hub/src/components/shared-primitives');
	await mkdir(dir, { recursive: true });
	const components = [];
	for (const item of registryPrimitives) {
		const target = `packages/hub/src/components/shared-primitives/${item.component}.svelte`;
		await writeFile(join(root, target), `<!-- ${item.component} -->\n<div></div>\n`);
		components.push({
			component: item.component,
			target,
			files: [target],
			owner: 'HubShared',
			status: 'EXISTING',
			branch: 'build/integration-4dec',
			commit: '013a2f3d72bafde33f157ef81710ee9c6ebcb04c',
			at: '2026-12-06T00:00:00.000Z',
			...(item.aliases.length ? { aliases: item.aliases } : {})
		});
	}
	await mkdir(join(root, 'packages/hub/src/services'), { recursive: true });
	await writeFile(
		join(root, 'packages/hub/src/services/existingClient.ts'),
		'export const existingClient = () => true;\n'
	);
	await writeFile(
		join(root, 'harness.build.json'),
		JSON.stringify(
			{ app: { package: 'packages/hub', modules: ['packages/hub/src/services/'] } },
			null,
			'\t'
		) + '\n'
	);
	await writeFile(
		join(root, 'harness.build.registry.json'),
		JSON.stringify({ schemaVersion: 1, components }, null, '\t') + '\n'
	);
	git('add', 'packages', 'harness.build.json', 'harness.build.registry.json');
	git('commit', '-m', 'seed library and modules');
}

export async function seedPriorPlanRun(root: string, prior: VaultRunSpec) {
	const folder = join('output/build-plans', prior.name, prior.runId);
	await mkdir(join(root, folder), { recursive: true });
	const runJson = {
		result: {
			name: prior.name,
			designRevision: '3d71a605622755b385380191585e42c52c68ab42',
			approvalItem: 'prior-item',
			imageFolder: folder,
			main: [
				{
					name: prior.name,
					description: 'The complete approved page.',
					usedBy: [],
					image: 'artboard-0.png'
				},
				...prior.sections.map((s, i) => ({ ...s, usedBy: [prior.name], image: `main-${i}.png` }))
			],
			shared: prior.shared.map((s, i) => ({
				name: s.name,
				description: s.description,
				usedBy: s.usedBy,
				decision: s.decision,
				designMatch: s.designMatch,
				image: `shared-${i}.png`
			})),
			data: prior.data
		},
		check: { passed: true }
	};
	await writeFile(join(root, folder, 'run.json'), JSON.stringify(runJson, null, 2) + '\n');
}

async function writeApprovedDesign(
	root: string,
	git: (...args: string[]) => string,
	target: VaultRunSpec
) {
	const htmlRel =
		target.name === 'VaultAddLoginDialog'
			? 'designs/vault-add-login-dialog/Desktop.html'
			: 'designs/vault-import-dialog/Desktop.html';
	const html = await readFile(join(repoRoot, htmlRel), 'utf8');
	await mkdir(join(root, 'designs/vault-dialog'), { recursive: true });
	const artboardPath = 'designs/vault-dialog/Desktop.html';
	await writeFile(join(root, artboardPath), html);
	git('add', artboardPath);
	git('commit', '-m', 'add artboard');
	const rev = git('rev-parse', 'HEAD').trim();
	const blob = git('rev-parse', `HEAD:${artboardPath}`).trim();
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	await writeFile(
		join(root, 'designs/pages', `${target.name}.json`),
		JSON.stringify({
			version: 1,
			page: target.name,
			decision: 'approved',
			approvalItem: 'item-1',
			revision: rev,
			artboards: [{ name: `${target.name}: desktop`, path: artboardPath, blob }],
			library: []
		})
	);
}

async function writeReplies(root: string, target: VaultRunSpec) {
	const repliesDir = join(root, `replies-${target.name}`);
	await mkdir(repliesDir, { recursive: true });
	const allNames = [
		target.name,
		...target.sections.map((s) => s.name),
		...target.shared.map((s) => s.name)
	];
	const stages: Record<string, unknown> = {
		data: { data: target.data },
		main: { sections: target.sections },
		shared: { components: target.shared.map(({ designMatch: _, ...rest }) => rest) },
		'elements-0': { items: target.elements },
		...visionStepsFor(allNames)
	};
	for (const [stage, output] of Object.entries(stages)) {
		const step = {
			inputs: { prompt: 'recorded' },
			measurement: { model: 'claude-haiku-5-5', costUsd: 0 },
			output
		};
		await writeFile(join(repliesDir, `step-${stage}-1.json`), JSON.stringify(step));
	}
	return repliesDir;
}

export async function runVaultDialogPlan(
	root: string,
	git: (...args: string[]) => string,
	target: VaultRunSpec,
	priorRuns: VaultRunSpec[]
) {
	await seedLibraryAndRepoModule(root, git);
	await writeApprovedDesign(root, git, target);
	for (const prior of priorRuns) await seedPriorPlanRun(root, prior);
	const repliesDir = await writeReplies(root, target);
	return runHarness(
		['plan', 'page', target.name, '--mock', '--replies', repliesDir, '--json'],
		root,
		false
	);
}
