import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runHarness } from './cli';
import { approvedScreen } from './build-plan-split-fixture';

const controlsScreen =
	'<meta name="artboard-size" content="600x400"><body style="margin:0;font:14px Arial"><main style="padding:20px">' +
	'<section style="display:flex;gap:16px;margin-bottom:24px">' +
	'<input placeholder="Title" style="box-sizing:border-box;width:160px;height:36px">' +
	'<button type="button" style="box-sizing:border-box;width:140px;height:40px">Save</button>' +
	'</section>' +
	'<section style="display:flex;gap:16px">' +
	'<input placeholder="Filter" style="box-sizing:border-box;width:160px;height:36px">' +
	'<button type="button" style="box-sizing:border-box;width:80px;height:28px">Add</button>' +
	'</section></main></body>';

export type VariantReplyMode = 'two-shared-buttons' | 'one-shared-button' | 'split-sections';

function repliesFor(mode: VariantReplyMode) {
	const sections = [
		{ name: 'Hero form', description: 'Primary entry region.' },
		{ name: 'Row actions', description: 'Secondary compact actions.' }
	];
	const sharedByMode = {
		'two-shared-buttons': [
			{
				name: 'Text input',
				description: 'Entry field.',
				usedBy: ['Hero form', 'Row actions'],
				decision: 'new',
				library: ''
			},
			{
				name: 'Primary button',
				description: 'Action button.',
				usedBy: ['Hero form'],
				decision: 'new',
				library: ''
			},
			{
				name: 'Compact button',
				description: 'Smaller action button.',
				usedBy: ['Row actions'],
				decision: 'new',
				library: ''
			}
		],
		'one-shared-button': [
			{
				name: 'Text input',
				description: 'Entry field.',
				usedBy: ['Hero form', 'Row actions'],
				decision: 'new',
				library: ''
			},
			{
				name: 'Action button',
				description: 'Action button.',
				usedBy: ['Hero form', 'Row actions'],
				decision: 'new',
				library: ''
			}
		],
		'split-sections': []
	};
	const elementByMode = {
		'two-shared-buttons': [
			{ name: 'Hero form', ids: ['e2'] },
			{ name: 'Row actions', ids: ['e5'] },
			{ name: 'Text input', ids: ['e3'] },
			{ name: 'Primary button', ids: ['e4'] },
			{ name: 'Compact button', ids: ['e7'] }
		],
		'one-shared-button': [
			{ name: 'Hero form', ids: ['e2'] },
			{ name: 'Row actions', ids: ['e5'] },
			{ name: 'Text input', ids: ['e3'] },
			{ name: 'Action button', ids: ['e4'] }
		],
		'split-sections': [
			{ name: 'Hero form', ids: ['e2'] },
			{ name: 'Row actions', ids: ['e5'] }
		]
	};
	const shared = sharedByMode[mode];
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
			data: [{ name: 'Form state', description: 'Holds entered values.', usedBy: ['Hero form'] }]
		},
		main: { sections },
		shared: { components: shared },
		'elements-0': { items: elementByMode[mode] },
		...visionSteps
	};
}

/** Plans a page with one control drawn at two sizes in MOCK mode: zero model spend. */
export async function mockSizeVariantPlan(
	root: string,
	git: (...args: string[]) => string,
	mode: VariantReplyMode
) {
	const env = await approvedScreen(root, git, controlsScreen);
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
