import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runHarness } from './cli';
import { approvedScreen } from './build-plan-split-fixture';

const icon =
	'<svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="currentColor"/></svg>';

const makeScreen = (secondaryWidth: number) =>
	'<meta name="artboard-size" content="640x300">' +
	'<body style="margin:0;font:14px Arial;background:#0d1a26;color:#f2f5fa">' +
	'<main style="padding:20px">' +
	'<div role="group" aria-label="Vault actions" style="display:flex;gap:12px">' +
	'<button type="button" style="box-sizing:border-box;width:120px;height:44px;background:#f3c33b;color:#0d1a26;border:none;border-radius:8px">' +
	`Backup${icon}</button>` +
	`<button type="button" style="box-sizing:border-box;width:${secondaryWidth}px;height:44px;background:#101f2d;color:#f2f5fa;border:1px solid #2c4259;border-radius:8px">` +
	`Notifications${icon}</button>` +
	'</div></main></body>';

export type ControlCoverageMode = 'merged-secondary' | 'unmapped-buttons' | 'same-size-styles';

function repliesFor(mode: ControlCoverageMode) {
	const sections = [
		{ name: 'Vault actions group', description: 'Row with Backup and Notifications buttons.' }
	];
	const shared =
		mode === 'merged-secondary'
			? [
					{
						name: 'Backup button',
						description: 'Button showing a 16x16 icon and the text "Backup".',
						usedBy: ['Vault actions group'],
						decision: 'new',
						library: ''
					},
					{
						name: 'Notifications button',
						description: 'Secondary button showing a 16x16 icon and the text "Notifications".',
						usedBy: ['Vault actions group'],
						decision: 'new',
						library: ''
					}
				]
			: [];
	const items =
		mode === 'merged-secondary'
			? [
					{ name: 'Vault actions group', ids: ['e2'] },
					{ name: 'Backup button', ids: ['e3'] },
					{ name: 'Notifications button', ids: ['e6'] }
				]
			: [{ name: 'Vault actions group', ids: ['e2'] }];
	const allParts = ['ExamplePage', ...sections.map((s) => s.name), ...shared.map((s) => s.name)];
	return {
		data: {
			data: [
				{
					name: 'Vault actions controller',
					description: 'Starts backup and toggles notifications.',
					usedBy: ['Vault actions group']
				}
			]
		},
		main: { sections },
		shared: { components: shared },
		'elements-0': { items },
		'vision-check-0-0': {
			items: allParts.map((name) => ({ name, problem: 'none', reason: 'Visible design content' }))
		}
	};
}

/** Plans a page with primary Backup and secondary Notifications buttons in MOCK mode ($0 spend). */
export async function mockControlCoveragePlan(
	root: string,
	git: (...args: string[]) => string,
	mode: ControlCoverageMode
) {
	const env = await approvedScreen(root, git, makeScreen(mode === 'same-size-styles' ? 120 : 156));
	const folder = join(root, 'fixture-replies-' + mode);
	await mkdir(folder, { recursive: true });
	for (const [stage, output] of Object.entries(repliesFor(mode))) {
		const step = {
			inputs: { prompt: 'recorded' },
			measurement: { model: 'claude-haiku-5-5', costUsd: 0 },
			output
		};
		await writeFile(join(folder, 'step-' + stage + '-1.json'), JSON.stringify(step));
	}
	const args = ['plan', 'page', 'ExamplePage', '--mock', '--replies', folder, '--json'];
	return runHarness(args, root, false, env);
}
