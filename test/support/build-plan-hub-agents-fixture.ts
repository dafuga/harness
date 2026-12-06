import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { approvedScreen } from './build-plan-split-fixture';
import { runHarness } from './cli';

const repoRoot = process.cwd();
const hubAgentsHtmlPath = join(repoRoot, 'designs/hub-agents-dialog/Desktop.html');

const hubLibraryPrimitives = [
	{ component: 'Sidebar', aliases: [] },
	{ component: 'DialogFrame', aliases: [] },
	{ component: 'PageHeader', aliases: [] },
	{ component: 'BrokerStatusList', aliases: [] },
	{ component: 'BrokerStatusRow', aliases: [] },
	{ component: 'StatusBadge', aliases: [] },
	{ component: 'ItemList', aliases: [] },
	{ component: 'CardFrame', aliases: [] },
	{ component: 'TextButton', aliases: ['ActionButton'] },
	{ component: 'TextInput', aliases: [] },
	{ component: 'SelectFieldButton', aliases: ['SelectField'] },
	{ component: 'IconOnlyCloseButton', aliases: ['CloseIconButton'] }
];

async function seedHubSharedLibrary(root: string) {
	const dir = join(root, 'packages/hub/src/components/shared-primitives');
	await mkdir(dir, { recursive: true });
	const components = [];
	for (const item of hubLibraryPrimitives) {
		const target = `packages/hub/src/components/shared-primitives/${item.component}.svelte`;
		await writeFile(join(root, target), `<!-- ${item.component} -->\n<div></div>\n`);
		components.push({
			component: item.component,
			target,
			files: [target],
			owner: 'HubShared',
			status: 'EXISTING',
			branch: 'build/integration-4dec',
			commit: '83dee7d910000000000000000000000000000000',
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

function hubAgentsReplies() {
	const sections = [
		{ name: 'Agent list', description: 'Page section. Left column listing all agents grouped by status.' },
		{ name: 'Agent status group', description: 'Reusable control, repeated four times (Needs you, Working, Idle, Offline).' },
		{ name: 'Agent row', description: 'Reusable control, repeated six times across the status groups.' },
		{ name: 'Agent chat pane', description: 'Page section. Right column showing the conversation with the selected agent.' },
		{ name: 'Chat header', description: 'Page section. Top bar inside the chat pane showing agent name and status.' },
		{ name: 'Message thread', description: 'Page section. Vertical list of four timestamped messages in the conversation.' },
		{ name: 'Decision buttons', description: 'Reusable control, 760x48 row beneath the thread with Approve Sat 09:00 and Not yet.' },
		{ name: 'Message composer', description: 'Reusable control, 760x80 bar at the bottom of the chat pane.' }
	];
	const shared = [
		{ name: 'Agent status list', description: 'Grouped list of agents under status headings.', usedBy: ['Agent list', 'Agent status group'], decision: 'adapt', library: 'BrokerStatusList' },
		{ name: 'Agent status row', description: 'Wide strip for one agent showing name, status badge, activity and metadata.', usedBy: ['Agent row'], decision: 'adapt', library: 'BrokerStatusRow' },
		{ name: 'Status badge', description: 'Small status label reading Needs you, Working, Idle or Offline.', usedBy: ['Agent row', 'Chat header'], decision: 'reuse', library: 'StatusBadge' },
		{ name: 'Message list', description: 'Chat list of messages in the message thread; each entry is a card frame holding one message.', usedBy: ['Message thread'], decision: 'adapt', library: 'ItemList' },
		{ name: 'Card frame', description: "Boxed container around one chat message's text and its timestamp.", usedBy: ['Message thread'], decision: 'reuse', library: 'CardFrame' },
		{ name: 'Action button', description: "Text button for a decision, shown with 'Approve Sat 09:00' and 'Not yet'.", usedBy: ['Decision buttons'], decision: 'adapt', library: 'TextButton' },
		{ name: 'Recipient chip', description: "Chip in the message composer showing 'Chief of Staff'.", usedBy: ['Message composer'], decision: 'new', library: '' },
		{ name: 'Text input', description: "Single-line text field with placeholder 'Message Chief of Staff...'.", usedBy: ['Message composer'], decision: 'reuse', library: 'TextInput' },
		{ name: 'Icon button', description: "Icon-only button with no visible text, labelled 'Send', that sends the message.", usedBy: ['Message composer'], decision: 'adapt', library: 'IconOnlyCloseButton' }
	];
	const items = [
		{ name: 'Agent list', ids: ['e200'] },
		{ name: 'Agent status group', ids: ['e201'] },
		{ name: 'Agent row', ids: ['e203'] },
		{ name: 'Agent chat pane', ids: ['e245'] },
		{ name: 'Chat header', ids: ['e246'] },
		{ name: 'Message thread', ids: ['e251'] },
		{ name: 'Decision buttons', ids: ['e264'] },
		{ name: 'Message composer', ids: ['e267'] },
		{ name: 'Agent status list', ids: ['e201', 'e209', 'e229', 'e237'] },
		{ name: 'Agent status row', ids: ['e203'] },
		{ name: 'Status badge', ids: ['e206'] },
		{ name: 'Message list', ids: ['e252', 'e255', 'e258', 'e261'] },
		{ name: 'Card frame', ids: ['e252'] },
		{ name: 'Action button', ids: ['e265'] },
		{ name: 'Recipient chip', ids: ['e270'] },
		{ name: 'Text input', ids: ['e271'] },
		{ name: 'Icon button', ids: ['e272'] }
	];
	const all = ['ExamplePage', ...sections.map((s) => s.name), ...shared.map((s) => s.name)];
	return {
		data: { data: [{ name: 'Agent roster store', description: 'Loads agent status and chat threads.', usedBy: ['Agent list', 'Agent chat pane'] }] },
		main: { sections },
		shared: { components: shared },
		'elements-0': { items },
		...visionStepsFor(all)
	};
}

export async function runHubAgentsFixturePlan(
	root: string,
	git: (...args: string[]) => string
) {
	const html = await readFile(hubAgentsHtmlPath, 'utf8');
	await seedHubSharedLibrary(root);
	const env = await approvedScreen(root, git, html);
	const folder = join(root, 'fixture-replies-hub-agents');
	await mkdir(folder, { recursive: true });
	for (const [stage, output] of Object.entries(hubAgentsReplies())) {
		const step = {
			inputs: { prompt: 'recorded' },
			measurement: { model: 'claude-haiku-5-5', costUsd: 0 },
			output
		};
		await writeFile(join(folder, 'step-' + stage + '-1.json'), JSON.stringify(step));
	}
	return runHarness(['plan', 'page', 'ExamplePage', '--mock', '--replies', folder, '--json'], root, false, env);
}
