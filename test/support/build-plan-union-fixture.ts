import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runHarness } from './cli';
import { approvedScreen } from './build-plan-split-fixture';

const pillStyle =
	'display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border:1px solid #2c4259;border-radius:99px;background:#14283b';
const dot = (color: string) =>
	`<i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color}"></i>`;
const card = (name: string, seen: string, status: string, color: string) =>
	'<li style="width:180px;padding:12px;border:1px solid #2c4259;background:#101f2d">' +
	`<div>${name}</div><div>${seen}</div>` +
	`<span style="${pillStyle}">${dot(color)}${status}</span></li>`;

const vaultScreen =
	'<meta name="artboard-size" content="900x500">' +
	'<body style="margin:0;font:14px Arial;background:#0d1a26;color:#f2f5fa">' +
	'<main style="padding:20px">' +
	'<header style="display:flex;align-items:center;gap:16px;margin-bottom:20px">' +
	'<h1 style="margin:0;font-size:24px">Vault settings</h1>' +
	`<span style="${pillStyle}">${dot('#34d399')}3 computers trusted</span>` +
	'</header>' +
	'<ul style="list-style:none;margin:0 0 16px;padding:0;display:flex;gap:16px">' +
	card('Studio Mac', 'Active now', 'Connected', '#34d399') +
	card('Atlas Book', 'Synced 2 min ago', 'Connected', '#34d399') +
	card('Birch Mini', 'Seen 1 hour ago', 'Idle', '#f3ad41') +
	'</ul>' +
	'<p style="margin:0">Trusted via your Google account · Last backup not recorded</p>' +
	'</main></body>';

const sections = [
	{ name: 'Vault header', description: 'Heading row with title and trusted count pill.' },
	{
		name: 'Trusted computers list',
		description: 'List of three trusted computer cards followed by the Google account footnote.'
	},
	{
		name: 'Connection status badge',
		description: 'Reusable pill showing each computer presence label across the three cards.'
	}
];

const shared = [
	{
		name: 'Section heading',
		description: 'Page title heading.',
		usedBy: ['Vault header'],
		decision: 'new',
		library: ''
	},
	{
		name: 'Computer card',
		description: 'One trusted computer card holding name, status line, and status pill.',
		usedBy: ['Trusted computers list'],
		decision: 'new',
		library: ''
	},
	{
		name: 'Computer entry list',
		description: 'Unordered list holding the three computer cards.',
		usedBy: ['Trusted computers list'],
		decision: 'new',
		library: ''
	},
	{
		name: 'Status pill',
		description: 'Inline status dot and label such as Connected or Idle.',
		usedBy: ['Connection status badge', 'Computer card', 'Vault header'],
		decision: 'new',
		library: ''
	}
];

const elementsPick = [
	{ name: 'Vault header', ids: ['e2'] },
	{ name: 'Trusted computers list', ids: ['e6', 'e22'] },
	{ name: 'Connection status badge', ids: ['e10', 'e15', 'e20'], separate: true },
	{ name: 'Section heading', ids: ['e3'] },
	{ name: 'Computer card', ids: ['e7'] },
	{ name: 'Computer entry list', ids: ['e6'] },
	{ name: 'Status pill', ids: ['e10'] }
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
					name: 'Trusted computers store',
					description: 'Loads trusted computers and status.',
					usedBy: ['Trusted computers list']
				}
			]
		},
		main: { sections },
		shared: { components: shared },
		'elements-0': { items: elementsPick },
		...visionSteps
	};
}

/** Plans a VaultSettings-shaped page where a fake main section spans three StatusPills inside cards. */
export async function mockUnionPillPlan(root: string, git: (...args: string[]) => string) {
	const env = await approvedScreen(root, git, vaultScreen);
	const folder = join(root, 'fixture-replies-union-pills');
	await mkdir(folder, { recursive: true });
	for (const [stage, output] of Object.entries(replies())) {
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
