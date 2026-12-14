import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { captureUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';

let browser: Browser;
beforeAll(async () => {
	browser = await (await loadChromium(process.cwd())).launch();
});
afterAll(async () => browser?.close());

const part = 'agents-heading-and-scope';
const target = 'packages/hub/src/built/pages/HubAgentsPage.svelte';
const agents = ['Chief of Staff', 'Astra', 'Ember', 'Terra'].map((name, index) => ({
	name,
	phoneName: index ? name : 'Chief',
	task: 'Assignment ' + index,
	actionLabel: 'Open chat'
}));
const props = { title: 'Agents', agents, summary: 'Your team, ready when you are.' };
const heading = '<h1>Agents</h1>';
const baseCss = '<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0}h1{margin:0 0 20px}p{margin:0 0 20px}</style>';
const cards = agents
	.map(
		({ name, task }) =>
			'<article><strong>' +
			name +
			'</strong><h2>' +
			task +
			'</h2><button type="button" onclick="this.setAttribute(\'aria-pressed\',\'true\')">Open chat</button></article>'
	)
	.join('');
const full = baseCss + heading + '<p>' + props.summary + '</p>' + cards;
async function render(content: string) {
	const page = await browser.newPage();
	try {
		await page.route('**/*', (route) =>
			route.fulfill({
				contentType: 'text/html',
				body:
					'<body data-hub-page><main data-page-slot><section data-part="' +
					part +
					'">' +
					content +
					'</section></main></body>'
			})
		);
		return await captureUiPart(page, part, true, { target, props });
	} finally {
		await page.close();
	}
}

test('accepts the full Agents page including all supplied rows', async () => {
	expect((await render(full)).map((shot) => shot.width)).toEqual([1440, 768, 390]);
});
test.each([
	['standalone heading', heading + 'Work Personal'],
	['empty state despite rows', heading + 'No agents available'],
	['missing heading', full.replace(heading, '')],
	['missing summary', full.replace(props.summary, '')],
	['omitted card', full.slice(0, full.lastIndexOf('<article>'))],
	['wrong task', full.replace('Astra', 'Unknown')],
	['hidden action', full.replaceAll('<button ', '<button hidden ')],
	['wrong action', full.replaceAll('Open chat', 'Review')],
	[
		'phone only',
		full + '<style>@media(max-width:400px){article:last-of-type{display:none}}</style>'
	]
])('rejects %s before eye review', async (_, html) => {
	await expect(render(html)).rejects.toMatchObject({
		code: 'PART_REVIEW_FAILED',
		message: expect.stringContaining('Required page content')
	});
});

test('only isolated Vault shell clearance may be empty and it must reserve inert space', async () => {
	const page = await browser.newPage();
	let html = '';
	const mount = {
		target: 'packages/hub/src/components/projects-sessions/VaultChief.svelte',
		props: { chiefLabel: 'Chief of Staff', phoneLabel: 'Chief' }
	};
	const valid =
		'<div data-part="vault-chief" data-chief-label="Chief of Staff" data-phone-label="Chief" aria-hidden="true" style="height:64px;pointer-events:none"></div>';
	try {
		await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: html }));
		html = valid;
		expect(await captureUiPart(page, 'vault-chief', true, mount)).toHaveLength(3);
		await expect(captureUiPart(page, 'vault-chief', true)).rejects.toThrow('Invalid rendered part');
		for (html of [
			valid + valid,
			valid.replace('64px', '1px'),
			valid.replace('none', 'auto'),
			valid.replace('true', 'false'),
			valid.replace('</div>', '<button>Chief</button></div>'),
			valid.replace('Chief of Staff', 'Other')
		]) {
			await expect(captureUiPart(page, 'vault-chief', true, mount)).rejects.toThrow(
				'Invalid rendered part'
			);
		}
	} finally {
		await page.close();
	}
});

test.each(['HubProjectDetailPage', 'HubTaskDetailPage'])(
	'checks %s actions in the same mounted page beyond the heading marker',
	async (name) => {
		const page = await browser.newPage();
		const project = name === 'HubProjectDetailPage';
		const mount = {
			target: 'packages/hub/src/built/pages/' + name + '.svelte',
			props: project
				? { name: 'Demo', apps: [{ name: 'Desktop', actionLabel: 'Open' }] }
				: { title: 'Demo', rows: [{ title: 'Demo', actionLabel: 'Open chat' }] }
		};
		const header =
			baseCss +
			'<header data-part="detail"><h1>Demo</h1>' +
			(project ? '<button type="button" onclick="this.setAttribute(\'aria-pressed\',\'true\')">Open project</button>' : '') +
			'</header>';
		const action = project
			? '<article>Desktop<button type="button" onclick="this.setAttribute(\'aria-pressed\',\'true\')">Open</button></article>'
			: '<button type="button" onclick="this.setAttribute(\'aria-pressed\',\'true\')">Open chat</button>';
		let html = '';
		const verify = () => captureUiPart(page, 'detail', true, mount);
		try {
			await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: html }));
			html = '<main data-page-slot><div>' + header + action + '</div></main>';
			expect(await verify()).toHaveLength(3);
			for (html of [
				'<main data-page-slot>' + header + '</main>' + action,
				'<main data-page-slot>' + header + '<div hidden>' + action + '</div></main>',
				'<main data-page-slot>' + header + '</main>'
			])
				await expect(verify()).rejects.toThrow('Required page content');
		} finally {
			await page.close();
		}
	}
);

test('names the exact render check and element when captureUiPart rejects a part', async () => {
	const page = await browser.newPage();
	let html = '';
	try {
		await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: html }));

		html = '<section data-part="CardFrame" class="cf"><h2 style="display:none"></h2></section>';
		await expect(captureUiPart(page, 'CardFrame', false)).rejects.toThrow(
			/Invalid rendered part.*part="CardFrame".*check=visible,meaningful.*<section[^>]*class="cf"/
		);

		html = '<div data-part="OtherPart">Hello</div>';
		await expect(captureUiPart(page, 'CardFrame', false)).rejects.toThrow(
			/Invalid rendered part.*part="CardFrame".*check=missing-element/
		);

		html = '<div data-part="CardFrame">A</div><div data-part="CardFrame">B</div>';
		await expect(captureUiPart(page, 'CardFrame', false)).rejects.toThrow(
			/Invalid rendered part.*part="CardFrame".*check=duplicate-element.*matches=2/
		);

		html = '<div data-part="CardFrame" style="width:2000px">Wide</div>';
		await expect(captureUiPart(page, 'CardFrame', false)).rejects.toThrow(
			/Invalid rendered part.*part="CardFrame".*check=fits.*<div/
		);

		html = '<script>throw new TypeError("Cannot read properties of undefined (reading \'length\')")</script>';
		await expect(captureUiPart(page, 'HubScheduledPage', false)).rejects.toThrow(
			/Invalid rendered part.*part="HubScheduledPage".*check=missing-element.*Cannot read properties of undefined/
		);
	} finally {
		await page.close();
	}
});
