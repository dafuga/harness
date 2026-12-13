import { test, expect, vi } from 'vitest';
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { withTempRepo } from './support/temporary';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import inputs from '../output/built-factories/UIPlanFactory/plan-ui-mock.inputs.json';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
const component = 'src/RequestCard.svelte';
const factory = 'ReviewFactory';
const step = 'review';
const actions = {
	kind: 'action',
	label: 'Approve request',
	selector: '#approve',
	component,
	prop: 'approve',
	factory,
	step,
	port: 'request'
};
const field = {
	kind: 'field',
	label: 'Requester',
	selector: '#requester',
	component,
	prop: 'agent',
	factory,
	step,
	port: 'requester'
};
const states = [
	['loading', 'Waiting for the first response', 'Show a loading indicator'],
	['empty', 'No requests are waiting', 'Show “All caught up”'],
	['error', 'The request failed', 'Keep the last result and show the error'],
	['populated', 'A request arrives', 'Show requester and approval action'],
	['disabled', 'No decision is available', 'Disable Approve'],
	['offline', 'The device is offline', 'Show saved requests and disable Approve'],
	['pending approval', 'A decision is in progress', 'Show Pending and prevent a second tap']
].map(([name, when, shows]) => ({ name, when, shows }));
const uiWiring = { bindings: [actions, field], states };
function write(root: string, file: string, source: string) {
	const path = join(root, file);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, source);
}
function setup(root: string) {
	write(
		root,
		'designs/factories/' + factory + '/factory.json',
		JSON.stringify({
			name: factory,
			steps: [{ id: step, inputs: ['request'], outputs: ['requester'] }]
		})
	);
	write(
		root,
		'output/built-factories/' + factory + '/steps/review/review.ts',
		'export async function executeReview(input){return {requester:input.request.name}}'
	);
	write(
		root,
		'designs/factories/UIBuildFactory/factory.json',
		JSON.stringify({
			name: 'UIBuildFactory',
			steps: [{ id: 'code-part', kind: 'ai', outputs: ['ui-part-code'] }]
		})
	);
	write(
		root,
		'output/built-factories/UIBuildFactory/steps/code-part/code-part.ts',
		readFileSync('output/built-factories/UIBuildFactory/steps/code-part/code-part.ts', 'utf8')
	);
}
async function plan(root: string, infer = false) {
	const run = await runFactory('UIPlanFactory', {
		uiProjectRoot: root,
		inputs: {
			...inputs,
			...(infer ? {} : { uiWiring }),
			domElements: [{ tag: 'span', selector: '#requester', attributes: { 'data-field': 'agent' } }]
		},
		fixture: infer
			? {
					'infer-data': {
						reply: {
							'infer-data output: non-visual data and behaviour needs': JSON.stringify({
								needs: 'Approve requests',
								uiWiring
							})
						}
					}
				}
			: undefined,
		flow: 'plan-ui-mock',
		mock: true,
		env: {},
		outDir: join(root, 'artifacts'),
		sleep: async () => {}
	});
	expect(run.status).toBe('passed');
	expect(run.uiWiring?.issues).toEqual([]);
	expect(JSON.parse(readFileSync(run.uiWiring!.path, 'utf8')).inventory).toContainEqual({
		kind: 'field',
		selector: '#requester',
		label: 'agent'
	});
	const markdown = run.actions.find((a) => String(a.request.path).endsWith('/plan.md'));
	expect(markdown?.request.content).toContain('ReviewFactory / review / request');
	expect(markdown?.request.content).toContain('pending approval');
	return run.uiWiring!;
}
test('factory handoff verifies committed ownership before accepting a component and flags glue in the receipt', async () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		setup(root);
		const report = await plan(root);
		git('add', '-f', 'artifacts/ui-wiring.json');
		git('commit', '-qm', 'approve ownership');
		const request = {
			name: 'synthetic',
			wiringPath: 'artifacts/ui-wiring.json',
			planCommit: git('rev-parse', 'HEAD')
		};
		const code =
			'<script>let {approve,agent}=$props();</script><button data-action="approve" onclick={approve}>Approve request</button><span data-field="agent">{agent}</span>';
		const run = (content: string, out: string) =>
			runFactory('UIBuildFactory', {
				root,
				outDir: join(root, out),
				fixture: {
					'code-part': {
						reply: { 'ui-part-code': JSON.stringify({ files: [{ path: component, content }] }) }
					}
				},
				mock: true,
				env: {},
				inputs: {
					...request,
					'wave-work': {},
					'prepared-targets': [{ path: component }],
					'judge-rows': [{ target: component }]
				}
			});
		const ok = await run(code, 'good');
		expect(ok.steps).toMatchObject([{ status: 'passed' }]);
		expect(ok.uiWiring?.sha256).toBe(report.sha256);
		const { bind } = await import(/* @vite-ignore */ pathToFileURL(ok.uiWiring!.adapter!).href);
		const dispatch = vi.fn();
		const props = bind(component, { read: () => 'Astra', dispatch });
		expect(props.agent).toBe('Astra');
		props.approve('decision');
		expect(dispatch).toHaveBeenCalledWith(
			expect.objectContaining({ factory, step, port: 'request' }),
			'decision'
		);
		const bad = await run(code.replace('{approve}>', '{()=>fetch("/manual")}>'), 'bad');
		expect(bad.status).toBe('failed');
		expect(bad.uiWiring?.adapter).toBeUndefined();
		expect(JSON.parse(readFileSync(bad.receiptPath, 'utf8')).uiWiring.issues.join(' ')).toMatch(
			/hand-written/i
		);
	}));
test('the review sheet exposes states, port and module on desktop and phone', async () =>
	withTempRepo(async ({ root }) => {
		setup(root);
		const { sheet } = await plan(root, true);
		const browser = await (await loadChromium(process.cwd())).launch();
		try {
			for (const width of [1440, 390]) {
				const page = await browser.newPage({ viewport: { width, height: 900 } });
				await page.goto(pathToFileURL(sheet).href);
				expect(await page.locator('article').count()).toBe(9);
				expect(await page.locator('body').innerText()).toContain('ReviewFactory → review');
				expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
					width
				);
				if (process.env.HARNESS_WIRING_PREVIEW === '1')
					await page.screenshot({ path: '/tmp/bsk53s-' + width + '.png', fullPage: true });
				await page.close();
			}
		} finally {
			await browser.close();
		}
	}));

test('detail mark slots resolve the approved icons before review without touching other files', async () => {
	const { resolveProjectMarks } =
		await import('../src/commands/development-tooling/factory-command/uiProjectMark');
	const { compile } = await import('svelte/compiler');
	const files = ['HubProjectDetailPage', 'HubTaskDetailPage', 'Other'].map((name, i) => ({
		path: 'packages/hub/src/built/pages/' + name + '.svelte',
		content:
			'<script>let {mark,name,project}=$props();const displayInitial=$derived(mark)</script>' +
			(i
				? '<span data-project-mark>{mark}</span>'
				: '<div class="project-mark">{displayInitial}</div>')
	}));
	const resolved = resolveProjectMarks(JSON.stringify({ files })) as string;
	const output = JSON.parse(resolved).files;
	for (const file of output.slice(0, 2)) {
		expect(file.content).toContain("mark === 'checkerboard'");
		expect(file.content).toContain('M3 3h6v6H3z');
		expect(file.content).not.toMatch(/>\{(displayInitial|mark)\}</);
		expect(() => compile(file.content, {})).not.toThrow();
	}
	expect(output[2]).toEqual(files[2]);
	expect(resolveProjectMarks(resolved)).toBe(resolved);
});

test('repair returns the checked output and relays the exact wiring diagnostics', async () => {
	const { repairUiCode } =
		await import('../src/commands/development-tooling/factory-command/factoryRunUiPrompt');
	const prompts: string[] = [];
	const issue = 'HubTasksPage: button#open needs data-action="openTask"';
	const result = await repairUiCode('pinned routes', async (prompt) => {
		prompts.push(prompt);
		return { output: prompts.length, issues: prompts.length === 1 ? [issue] : [] };
	});
	expect(prompts).toHaveLength(2);
	expect(prompts[1]).toContain('pinned routes');
	expect(prompts[1]).toContain(issue);
	expect(result).toMatchObject({ output: 2, issues: [] });
});

test('repair stops after two corrections and propagates provider errors immediately', async () => {
	const { repairUiCode } =
		await import('../src/commands/development-tooling/factory-command/factoryRunUiPrompt');
	let attempts = 0;
	const result = await repairUiCode('base', async () => ({
		output: ++attempts,
		issues: ['missing route']
	}));
	expect(attempts).toBe(3);
	expect(result.issues).toEqual(['missing route']);
	attempts = 0;
	await expect(
		repairUiCode('base', async () => {
			attempts++;
			throw new Error('429');
		})
	).rejects.toThrow('429');
	expect(attempts).toBe(1);
});
