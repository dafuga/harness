import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { approvedScreen } from '../../support/build-plan-split-fixture';
import { runHarness } from '../../support/cli';
import { withTempRepo } from '../../support/temporary';

const dialogScreen =
	'<meta name="artboard-size" content="640x420">' +
	'<body style="margin:0;font:14px Arial;background:#0d1a26;color:#f2f5fa">' +
	'<main style="padding:20px">' +
	'<section style="padding:16px;border:1px solid #2c4259;background:#101f2d;border-radius:12px">' +
	'<h2 style="margin:0 0 12px">This device</h2>' +
	'<ul style="list-style:none;margin:0;padding:0">' +
	'<li style="padding:4px 0"><div style="display:flex;justify-content:space-between"><span>Device</span><b>Studio Mac</b></div></li>' +
	'<li style="padding:4px 0"><div style="display:flex;justify-content:space-between"><span>Account</span><b>daniel@example.com</b></div></li>' +
	'</ul>' +
	'</section>' +
	'<div role="group" aria-label="Dialog actions" style="display:flex;gap:12px;margin-top:20px">' +
	'<button type="button" style="box-sizing:border-box;width:100px;height:40px;background:#101f2d;color:#f2f5fa;border:1px solid #2c4259;border-radius:8px">Cancel</button>' +
	'<button type="button" style="box-sizing:border-box;width:150px;height:40px;background:#f3c33b;color:#0d1a26;border:none;border-radius:8px">Export backup</button>' +
	'</div></main></body>';

const sections = [
	{ name: 'Device identity section', description: 'Card showing this device metadata.' },
	{ name: 'Dialog actions', description: 'Cancel and Export backup buttons.' }
];

const shared = [
	{
		name: 'Device identity card',
		description: 'Card holding device metadata rows.',
		usedBy: ['Device identity section'],
		decision: 'new',
		library: ''
	},
	{
		name: 'Identity list',
		description: 'Unordered list of two device identity rows.',
		usedBy: ['Device identity card'],
		decision: 'new',
		library: ''
	},
	{
		name: 'Identity list row',
		description: 'Single row inside the device identity list.',
		usedBy: ['Identity list'],
		decision: 'new',
		library: ''
	},
	{
		name: 'Label value pair',
		description: 'Label and value pair for device metadata.',
		usedBy: ['Identity list row'],
		decision: 'new',
		library: ''
	},
	{
		name: 'Cancel button',
		description: 'Secondary button labeled "Cancel".',
		usedBy: ['Dialog actions'],
		decision: 'new',
		library: ''
	}
];

function replies() {
	const allParts = ['ExamplePage', ...sections.map((s) => s.name), ...shared.map((s) => s.name)];
	const visionSteps: Record<string, unknown> = {};
	for (let i = 0; i < allParts.length; i += 5) {
		visionSteps['vision-check-0-' + i] = {
			items: allParts
				.slice(i, i + 5)
				.map((name) => ({ name, problem: 'none', reason: 'Visible design content' }))
		};
	}
	return {
		data: {
			data: [
				{
					name: 'Vault backup exporter',
					description: 'Exports an encrypted vault backup.',
					usedBy: ['Dialog actions']
				}
			]
		},
		main: { sections },
		shared: { components: shared },
		'elements-0': {
			items: [
				{ name: 'Device identity section', ids: ['e2'] },
				{ name: 'Dialog actions', ids: ['e13'] },
				{ name: 'Device identity card', ids: ['e2'] },
				{ name: 'Identity list', ids: ['e4'] },
				{ name: 'Identity list row', ids: ['e5'] },
				{ name: 'Label value pair', ids: ['e6'] },
				{ name: 'Cancel button', ids: ['e14'] }
			]
		},
		...visionSteps
	};
}

describe('VaultBackupDialog plan fixture (075fbea690c5 defects)', () => {
	test(
		'drops nested single-use list/row wrappers around LabelValuePair and maps missing Export backup button',
		() =>
			withTempRepo(async ({ root, git }) => {
				const env = await approvedScreen(root, git, dialogScreen);
				const folder = join(root, 'fixture-replies-vault-backup');
				await mkdir(folder, { recursive: true });
				for (const [stage, output] of Object.entries(replies())) {
					const step = {
						inputs: { prompt: 'recorded' },
						measurement: { model: 'claude-haiku-5-5', costUsd: 0 },
						output
					};
					await writeFile(join(folder, 'step-' + stage + '-1.json'), JSON.stringify(step));
				}
				const run = await runHarness(
					['plan', 'page', 'ExamplePage', '--mock', '--replies', folder, '--json'],
					root,
					false,
					env
				);
				expect(run.stderr).toContain('MOCK');
				const result = JSON.parse(run.stdout);
				expect(result.generation.costUsd).toBe(0);
				const sharedNames: string[] = result.shared.map((p: { name: string }) => p.name);
				expect(sharedNames).not.toContain('Identity list');
				expect(sharedNames).not.toContain('Identity list row');
				const pair = result.shared.find((p: { name: string }) => p.name === 'Label value pair');
				expect(pair?.usedBy).toEqual(['Device identity card']);
				const button = result.shared.find((p: { name: string }) => p.name === 'Cancel button');
				expect(button?.description).toContain('Export backup');
				expect(button?.styleVariants).toHaveLength(1);
				expect(button?.styleVariants[0]?.label).toBe('Export backup');
				const check = JSON.parse(await readFile(join(root, result.imageFolder, 'check.json'), 'utf8'));
				expect(check.passed).toBe(true);
			}),
		90000
	);
});
