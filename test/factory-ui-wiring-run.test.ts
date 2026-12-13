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

test('Hub save-plan ignores invented plan-sections/plan-shared targets while keeping fixture checks strict', async () =>
	withTempRepo(async ({ root }) => {
		const { wireStep } =
			await import('../src/commands/development-tooling/factory-command/uiWiringRun');
		const pagePath = 'packages/reports/src/built/pages/HubHomePage.svelte';
		write(root, pagePath, '<script lang="ts">let { quietLine } = $props();</script>');
		write(
			root,
			'designs/factories/HomeFactory/factory.json',
			JSON.stringify({
				name: 'HomeFactory',
				steps: [{ id: 'load-quiet-line', inputs: [], outputs: ['quietLine'] }]
			})
		);
		write(
			root,
			'output/built-factories/HomeFactory/steps/load-quiet-line/load-quiet-line.ts',
			'export async function executeLoadQuietLine(){return {quietLine:"3 linked computers"}}'
		);
		const cfg = {
			root,
			outDir: join(root, 'artifacts'),
			mock: false,
			spec: { name: 'UIPlanFactory', steps: [] },
			modelLadder: [{ model: 'muse-ember-1.1', effort: 'medium' }]
		} as never;
		const ctx = { bag: {}, tally: { tokenCalls: [] }, receipts: [] } as never;
		const saveLoaded = wireStep(cfg, ctx, { uiProjectRoot: root } as never, 'save-plan')({
			fn: async () => ({ 'plan.txt': 'plan', 'plan.md': '# plan' })
		} as never);
		const inferKey = 'infer-data output: non-visual data and behaviour needs';
		const baseInput = {
			'validated target name': 'HubHomePage',
			kind: 'page',
			domElements: [
				{ tag: 'p', selector: 'main p.ny-quiet-line', field: 'quietLine', label: 'Quiet status line' }
			],
			'plan-sections output': [{ id: 'quiet-status-line', title: 'QuietStatusLine' }],
			'plan-shared output': [{ name: 'QuietStatusLine', kind: 'component' }],
			[inferKey]: JSON.stringify({
				needs: 'Home summary',
				uiWiring: {
					bindings: [],
					states: [
						{
							name: 'populated',
							when: 'Home loaded',
							shows: 'Quiet status line',
							fixtureProps: { [pagePath]: { needsYouCount:4,blockedCount:1,inProgressCount:2,agentsCount:4,overviewStatus:'Online',quota:72,computers:3,quietLine:'3 linked computers · 72% quota remaining' } }
						},
						{ name: 'loading', notApplicable: 'Shell skeleton' },
						{ name: 'empty', notApplicable: 'Always shows summary' },
						{ name: 'error', notApplicable: 'Shell error banner' },
						{ name: 'disabled', notApplicable: 'Read-only summary' },
						{ name: 'offline', notApplicable: 'Shell offline banner' },
						{ name: 'pending approval', notApplicable: 'No approval actions' }
					]
				}
			})
		};
		const saved = (await saveLoaded.fn(baseInput, {
			'filesystem.write-plan': async () => ({})
		})) as { uiWiring: { components?: { component: string }[] } };
		expect(saved.uiWiring.components?.map((c) => c.component)).toEqual([pagePath]);

		const badInput = {
			...baseInput,
			[inferKey]: JSON.stringify({
				needs: 'Home summary',
				uiWiring: {
					bindings: [],
					states: [
						{
							name: 'populated',
							when: 'Home loaded',
							shows: 'Quiet status line',
							fixtureProps: { 'src/components/QuietStatusLine.svelte': { value: 'invented' } }
						}
					]
				}
			})
		};
		await expect(
			saveLoaded.fn(badInput, { 'filesystem.write-plan': async () => ({}) })
		).rejects.toThrow(/unregistered component "src\/components\/QuietStatusLine\.svelte"/);
	}));

test('Hub infer-data pins real final component paths and repairs composition and binding plan issues', async () =>
	withTempRepo(async ({ root }) => {
		const { wireStep } =
			await import('../src/commands/development-tooling/factory-command/uiWiringRun');
		const pagePath = 'packages/reports/src/built/pages/HubAgentsPage.svelte';
		const headingPath =
			'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
		const cardPath = 'packages/reports/src/components/projects-sessions/hub-home/HubAgentCard.svelte';
		write(root, pagePath, '<script lang="ts">let { agents } = $props();</script>');
		write(root, headingPath, '<script lang="ts">let { title } = $props();</script>');
		write(root, cardPath, '<script lang="ts">let { openChat } = $props();</script>');
		write(
			root,
			'designs/factories/AgentsFactory/factory.json',
			JSON.stringify({
				name: 'AgentsFactory',
				steps: [
					{ id: 'load-agents', inputs: [], outputs: ['agents'] },
					{ id: 'open-chat', inputs: ['agentId'], outputs: [] }
				]
			})
		);
		write(
			root,
			'output/built-factories/AgentsFactory/steps/load-agents/load-agents.ts',
			'export async function executeLoadAgents(){return {agents:[]}}'
		);
		write(
			root,
			'output/built-factories/AgentsFactory/steps/open-chat/open-chat.ts',
			'export async function executeOpenChat(){return {}}'
		);
		const cfg = {
			root,
			outDir: join(root, 'artifacts'),
			mock: false,
			spec: { name: 'UIPlanFactory', steps: [] },
			modelLadder: [{ model: 'muse-ember-1.1', effort: 'medium' }]
		} as never;
		const ctx = { bag: {}, tally: { tokenCalls: [] }, receipts: [] } as never;
		const prompts: string[] = [];
		const inferKey = 'infer-data output: non-visual data and behaviour needs';
		const inferLoaded = wireStep(cfg, ctx, { uiProjectRoot: root } as never, 'infer-data')({
			fn: async (_input: Record<string, unknown>, deps: Record<string, unknown>) => {
				const model = deps.model as (req: Record<string, unknown>) => Promise<Record<string, unknown>>;
				return model({ systemPrompt: 'BASE' });
			}
		} as never);
		await inferLoaded.fn(
			{
				'validated target name': 'HubAgentsPage',
				kind: 'page',
				domElements: [{ tag: 'button', selector: '#pg-open-chat', label: 'Open chat' }]
			},
			{
				model: async (req: Record<string, unknown>) => {
					prompts.push(String(req.systemPrompt ?? ''));
					if (prompts.length === 1) {
						return {
							[inferKey]: JSON.stringify({
								needs: 'Agents',
								uiWiring: {
									bindings: [],
									states: [
										{
											name: 'populated',
											when: 'Loaded',
											shows: 'Agent cards',
											fixtureProps: { [pagePath]: { agents: [] } }
										},
										{ name: 'loading', notApplicable: 'Skeleton' },
										{ name: 'empty', notApplicable: 'Empty' },
										{ name: 'error', notApplicable: 'Error' },
										{ name: 'disabled', notApplicable: 'Disabled' },
										{ name: 'offline', notApplicable: 'Offline' },
										{ name: 'pending approval', notApplicable: 'No approvals' }
									]
								}
							})
						};
					}
					return {
						[inferKey]: JSON.stringify({
							needs: 'Agents repaired',
							uiWiring: {
								bindings: [
									{
										kind: 'field',
										selector: 'h1#ny-title',
										label: 'Agents',
										component: headingPath,
										prop: 'title',
										factory: 'AgentsFactory',
										step: 'load-agents',
										port: 'agents'
									},
									{
										kind: 'action',
										selector: '#pg-open-chat',
										label: 'Open chat',
										component: cardPath,
										prop: 'openChat',
										factory: 'AgentsFactory',
										step: 'open-chat',
										port: 'agentId'
									}
								],
								states: [
									{
										name: 'populated',
										when: 'Loaded',
										shows: 'Agent cards',
										fixtureProps: {
											[pagePath]: { agents: [] },
											[headingPath]: { title: 'Agents' },
											[cardPath]: {}
										}
									},
									{ name: 'loading', notApplicable: 'Skeleton' },
									{ name: 'empty', notApplicable: 'Empty' },
									{ name: 'error', notApplicable: 'Error' },
									{ name: 'disabled', notApplicable: 'Disabled' },
									{ name: 'offline', notApplicable: 'Offline' },
									{ name: 'pending approval', notApplicable: 'No approvals' }
								]
							}
						})
					};
				}
			}
		);
		expect(prompts.length).toBeGreaterThanOrEqual(2);
		expect(prompts[0]).toContain('Pinned binding table');
		expect(prompts[0]).toContain(headingPath);
		expect(prompts[0]).toContain(cardPath);
		const repairPayload = JSON.parse(prompts[1].split('\n').at(-1) ?? '{}') as {
			allowedPaths?: string[];
			bindings?: { component: string; prop: string }[];
			issues: string[];
		};
		expect(repairPayload.allowedPaths).toEqual(expect.arrayContaining([pagePath, headingPath, cardPath]));
		expect(repairPayload.bindings).toEqual(
			expect.arrayContaining([expect.objectContaining({ component: pagePath, prop: 'agents' })])
		);
		expect(repairPayload.issues.some((i) => i.includes('must compose catalog component SectionHeading'))).toBe(
			true
		);
		expect(repairPayload.issues.some((i) => i.includes('must compose catalog component HubAgentCard'))).toBe(
			true
		);
	}));
