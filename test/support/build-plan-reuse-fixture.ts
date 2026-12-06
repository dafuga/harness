import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { approvedScreen } from './build-plan-split-fixture';
import { runHarness } from './cli';

const repoRoot = process.cwd();

const registryPrimitives = [
	{ component: 'CardFrame', aliases: ['ContentCardFrame'] },
	{ component: 'TextButton', aliases: ['ContinueButton', 'PrimaryActionButton'] },
	{ component: 'TextInput', aliases: ['AddressTextInput', 'SelectField', 'MessageTextField'] },
	{ component: 'IconOnlyCloseButton', aliases: [] },
	{ component: 'CloseIconButton', aliases: [] },
	{ component: 'StatusBadge', aliases: [] },
	{ component: 'StatusChip', aliases: [] },
	{ component: 'DetailRow', aliases: [] },
	{ component: 'LabelValuePair', aliases: ['LabelAndValuePair'] }
];

async function seedSharedLibrary(root: string) {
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

function newDeviceCodeReplies() {
	const sections = [
		{ name: 'Heading and account context', description: 'Page heading and account subtitle.' },
		{ name: 'Sign-in code block', description: 'Six-digit code panel.' },
		{ name: 'Approval status line', description: 'Spinner, waiting text, and expiry countdown.' },
		{ name: 'Get a new code button', description: 'Outlined button to request a new code.' },
		{ name: 'Approval instruction text', description: 'Centered helper sentence.' },
		{ name: 'Requesting device footer', description: 'Footer identifying the requesting device.' }
	];
	const shared = [
		{ name: 'Centered card frame', description: 'Bordered card centering page content.', usedBy: ['Heading and account context'], decision: 'new', library: '' },
		{ name: 'Page heading', description: 'Bold centered page title.', usedBy: ['Heading and account context'], decision: 'new', library: '' },
		{ name: 'Account type label', description: 'Small muted subtitle Personal account.', usedBy: ['Heading and account context'], decision: 'new', library: '' },
		{ name: 'Code display panel', description: 'Light grey rounded panel framing the code.', usedBy: ['Sign-in code block'], decision: 'new', library: '' },
		{ name: 'Six-digit code text', description: 'Large bold numeric text 482 913.', usedBy: ['Sign-in code block'], decision: 'new', library: '' },
		{ name: 'Pending spinner', description: 'Circular loading spinner.', usedBy: ['Approval status line'], decision: 'new', library: '' },
		{ name: 'Waiting status message', description: 'Muted text Waiting for approval.', usedBy: ['Approval status line'], decision: 'new', library: '' },
		{ name: 'Code expiry countdown', description: 'Bold text Code expires in 4:32.', usedBy: ['Approval status line'], decision: 'new', library: '' },
		{ name: 'Secondary outlined button', description: 'Outlined button labelled Get a new code.', usedBy: ['Get a new code button'], decision: 'new', library: '' },
		{ name: 'Centered helper text', description: 'Muted sentence explaining what to do next.', usedBy: ['Approval instruction text'], decision: 'new', library: '' },
		{ name: 'Device identity row', description: 'Centered row This device harbor-mbp-2.', usedBy: ['Requesting device footer'], decision: 'new', library: '' }
	];
	const items = [
		{ name: 'Heading and account context', ids: ['e4', 'e5'] },
		{ name: 'Sign-in code block', ids: ['e6'] },
		{ name: 'Approval status line', ids: ['e8'] },
		{ name: 'Get a new code button', ids: ['e15'] },
		{ name: 'Approval instruction text', ids: ['e16'] },
		{ name: 'Requesting device footer', ids: ['e17'] },
		{ name: 'Centered card frame', ids: ['e3'] },
		{ name: 'Page heading', ids: ['e4'] },
		{ name: 'Account type label', ids: ['e5'] },
		{ name: 'Code display panel', ids: ['e6'] },
		{ name: 'Six-digit code text', ids: ['e7'] },
		{ name: 'Pending spinner', ids: ['e10'] },
		{ name: 'Waiting status message', ids: ['e13'] },
		{ name: 'Code expiry countdown', ids: ['e14'] },
		{ name: 'Secondary outlined button', ids: ['e15'] },
		{ name: 'Centered helper text', ids: ['e16'] },
		{ name: 'Device identity row', ids: ['e17'] }
	];
	const all = ['ExamplePage', ...sections.map((s) => s.name), ...shared.map((s) => s.name)];
	return {
		data: { data: [{ name: 'Device code approval controller', description: 'Polls approval state.', usedBy: ['Approval status line'] }] },
		main: { sections },
		shared: { components: shared },
		'elements-0': { items },
		...visionStepsFor(all)
	};
}

function privateBrowserReplies() {
	const sections = [
		{ name: 'Browser toolbar', description: 'Top control row with navigation, address, and actions.' },
		{ name: 'Remote page viewport', description: 'Large panel showing the live remote page. The form belongs to the remote page.' },
		{ name: 'Session status footer', description: 'Single line of small grey status text.' }
	];
	const shared = [
		{ name: 'Back button', description: 'Icon-only button with a left arrow.', usedBy: ['Browser toolbar'], decision: 'new', library: '' },
		{ name: 'Forward button', description: 'Icon-only button with a right arrow.', usedBy: ['Browser toolbar'], decision: 'new', library: '' },
		{ name: 'Reload button', description: 'Icon-only button with a circular arrow.', usedBy: ['Browser toolbar'], decision: 'new', library: '' },
		{ name: 'Address field', description: 'Read-only field showing the current page URL.', usedBy: ['Browser toolbar'], decision: 'new', library: '' },
		{ name: 'Keyboard icon button', description: 'Icon-only button with a keyboard glyph.', usedBy: ['Browser toolbar'], decision: 'new', library: '' },
		{ name: 'Take over button', description: 'Filled brown primary button handing control to the user.', usedBy: ['Browser toolbar'], decision: 'new', library: '' },
		{ name: 'End session button', description: 'Text-only secondary button ending the browser session.', usedBy: ['Browser toolbar'], decision: 'new', library: '' },
		{ name: 'Remote login form', description: 'Login form belonging to the remote page.', usedBy: ['Remote page viewport'], decision: 'new', library: '' },
		{ name: 'Email address label', description: 'Small text label reading Email address.', usedBy: ['Remote login form'], decision: 'new', library: '' },
		{ name: 'Email address field', description: 'Bordered text input inside the remote login form.', usedBy: ['Remote login form'], decision: 'new', library: '' },
		{ name: 'Continue button', description: 'Dark full-width button submitting the remote login form.', usedBy: ['Remote login form'], decision: 'new', library: '' },
		{ name: 'Status text line', description: 'Single line of small grey status text.', usedBy: ['Session status footer'], decision: 'new', library: '' }
	];
	const items = [
		{ name: 'Browser toolbar', ids: ['e52'] },
		{ name: 'Remote page viewport', ids: ['e75'] },
		{ name: 'Session status footer', ids: ['e81'] },
		{ name: 'Back button', ids: ['e54'] },
		{ name: 'Forward button', ids: ['e57'] },
		{ name: 'Reload button', ids: ['e60'] },
		{ name: 'Address field', ids: ['e64'] },
		{ name: 'Keyboard icon button', ids: ['e69'] },
		{ name: 'Take over button', ids: ['e73'] },
		{ name: 'End session button', ids: ['e74'] },
		{ name: 'Remote login form', ids: ['e77'] },
		{ name: 'Email address label', ids: ['e78'] },
		{ name: 'Email address field', ids: ['e79'] },
		{ name: 'Continue button', ids: ['e80'] },
		{ name: 'Status text line', ids: ['e81'] }
	];
	const all = ['ExamplePage', ...sections.map((s) => s.name), ...shared.map((s) => s.name)];
	return {
		data: { data: [{ name: 'Browser session controller', description: 'Drives navigation and takeover.', usedBy: ['Browser toolbar'] }] },
		main: { sections },
		shared: { components: shared },
		'elements-0': { items },
		...visionStepsFor(all)
	};
}

function newDeviceCodePairingAttempts() {
	const base = newDeviceCodeReplies();
	const cleanShared = base.shared.components.map((c) =>
		c.name === 'Code display panel'
			? { ...c, name: 'Device code card', description: 'CardFrame displaying one device code value.' }
			: c
	);
	const cleanItems = base['elements-0'].items.map((item) =>
		item.name === 'Code display panel' ? { ...item, name: 'Device code card' } : item
	);
	const cleanAll = ['ExamplePage', ...base.main.sections.map((s) => s.name), ...cleanShared.map((s) => s.name)];
	return [
		['data-1', { data: [{ name: 'Pairing session store', description: 'Stores session.', usedBy: ['Pairing code'] }, { name: 'Pairing code generator', description: 'Generates code.', usedBy: ['Pairing code'] }] }],
		['data-2', { data: [{ name: 'Device code session store', description: 'Stores session.', usedBy: ['Sign-in code block'] }, { name: 'Device code generator', description: 'Generates code.', usedBy: ['Sign-in code block'] }] }],
		['main-1', { sections: base.main.sections.map((s) => (s.name === 'Sign-in code block' ? { ...s, name: 'Pairing code' } : s)) }],
		['main-2', base.main],
		['shared-1', { components: cleanShared.map((c) => (c.name === 'Device code card' ? { ...c, name: 'Pairing code card' } : c)) }],
		['shared-2', { components: cleanShared }],
		['elements-0-1', { items: cleanItems }],
		...Object.entries(visionStepsFor(cleanAll)).map(([k, v]) => [`${k}-1`, v] as [string, unknown])
	] as [string, unknown][];
}

export async function runReuseFixturePlan(
	root: string,
	git: (...args: string[]) => string,
	fixture: 'new-device-code' | 'private-browser-viewer' | 'new-device-code-pairing'
) {
	const htmlPath =
		fixture === 'private-browser-viewer'
			? join(repoRoot, 'designs/private-browser-viewer-page/Desktop.html')
			: join(repoRoot, 'designs/new-device-code-page/Desktop.html');
	const html = await readFile(htmlPath, 'utf8');
	await seedSharedLibrary(root);
	const env = await approvedScreen(root, git, html);
	const folder = join(root, 'fixture-replies-' + fixture);
	await mkdir(folder, { recursive: true });
	const entries: [string, unknown][] =
		fixture === 'new-device-code-pairing'
			? newDeviceCodePairingAttempts()
			: Object.entries(fixture === 'new-device-code' ? newDeviceCodeReplies() : privateBrowserReplies()).map(
					([stage, output]) => [`${stage}-1`, output]
				);
	for (const [key, output] of entries) {
		const step = {
			inputs: { prompt: 'recorded' },
			measurement: { model: 'claude-haiku-5-5', costUsd: 0 },
			output
		};
		await writeFile(join(folder, 'step-' + key + '.json'), JSON.stringify(step));
	}
	return runHarness(['plan', 'page', 'ExamplePage', '--mock', '--replies', folder, '--json'], root, false, env);
}
