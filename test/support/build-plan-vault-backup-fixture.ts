import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { approvedScreen } from './build-plan-split-fixture';
import { runHarness } from './cli';

const repoRoot = process.cwd();
const vaultBackupBlob = 'e3800332ab106281c1a42ca258e9c16ec2648e63';

const vaultLibraryPrimitives = [
	{ component: 'DialogFrame', aliases: [] },
	{ component: 'SelectFieldButton', aliases: ['SelectField'] },
	{ component: 'ActionButton', aliases: ['TextButton', 'PrimaryActionButton'] },
	{ component: 'IconOnlyCloseButton', aliases: ['CloseIconButton'] },
	{ component: 'DetailRow', aliases: [] },
	{ component: 'LabelValuePair', aliases: ['LabelAndValuePair'] }
];

async function seedVaultSharedLibrary(root: string) {
	const dir = join(root, 'packages/hub/src/components/shared-primitives');
	await mkdir(dir, { recursive: true });
	const components = [];
	for (const item of vaultLibraryPrimitives) {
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
	await writeFile(
		join(root, 'harness.build.json'),
		JSON.stringify({ app: { package: 'packages/hub' } }, null, '\t') + '\n'
	);
	await writeFile(
		join(root, 'harness.build.registry.json'),
		JSON.stringify({ schemaVersion: 1, components }, null, '\t') + '\n'
	);
}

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

function vaultBackupReplies() {
	const sections = [
		{ name: 'Recovery device selector', description: 'Label and dropdown picker for recovery device.' },
		{ name: 'Device details', description: 'Device ID and public-key fingerprint metadata.' },
		{ name: 'Encryption status', description: 'Lock icon and encryption note.' },
		{ name: 'Dialog footer actions', description: 'Cancel and Export backup buttons.' }
	];
	const shared = [
		{ name: 'Select field button', description: 'Recovery device picker dropdown button.', usedBy: ['Recovery device selector'], decision: 'reuse', library: 'SelectFieldButton' },
		{ name: 'Cancel button', description: 'Secondary outlined Cancel button.', usedBy: ['Dialog footer actions'], decision: 'new', library: '' },
		{ name: 'Export backup button', description: 'Primary filled Export backup button.', usedBy: ['Dialog footer actions'], decision: 'new', library: '' }
	];
	const items = [
		{ name: 'Recovery device selector', ids: ['e66'] },
		{ name: 'Device details', ids: ['e75'] },
		{ name: 'Encryption status', ids: ['e82'] },
		{ name: 'Dialog footer actions', ids: ['e87'] },
		{ name: 'Select field button', ids: ['e68'] },
		{ name: 'Cancel button', ids: ['e88'] },
		{ name: 'Export backup button', ids: ['e89'] }
	];
	const all = ['ExamplePage', ...sections.map((s) => s.name), ...shared.map((s) => s.name)];
	return {
		data: { data: [{ name: 'Vault backup export action', description: 'Encrypts and exports vault backup.', usedBy: ['Dialog footer actions'] }] },
		main: { sections },
		shared: { components: shared },
		'elements-0': { items },
		...visionStepsFor(all)
	};
}

export async function runVaultBackupFixturePlan(
	root: string,
	git: (...args: string[]) => string
) {
	const html = execFileSync('git', ['cat-file', '-p', vaultBackupBlob], {
		cwd: repoRoot,
		encoding: 'utf8'
	});
	await seedVaultSharedLibrary(root);
	const env = await approvedScreen(root, git, html);
	const folder = join(root, 'fixture-replies-vault-backup');
	await mkdir(folder, { recursive: true });
	for (const [stage, output] of Object.entries(vaultBackupReplies())) {
		const step = {
			inputs: { prompt: 'recorded' },
			measurement: { model: 'claude-haiku-5-5', costUsd: 0 },
			output
		};
		await writeFile(join(folder, 'step-' + stage + '-1.json'), JSON.stringify(step));
	}
	return runHarness(['plan', 'page', 'ExamplePage', '--mock', '--replies', folder, '--json'], root, false, env);
}
