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
			kind: 'component',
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
	}), 15_000);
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
							fixtureProps: {
								[pagePath]: {
									quota: 72,
									computers: 3,
									overview: { activeTasksCount: 2, blockedTasksCount: 1, needsYouCount: 4, activeAgentsCount: 4, upcomingRemindersCount: 1, syncedAt: 1700000000000 }
								},
								'packages/reports/src/built/components/PageHeading.svelte': { title: 'Home' },
								'packages/reports/src/built/components/StatusCard.svelte': {
									title: 'Needs you',
									overview: { activeTasksCount: 2, blockedTasksCount: 1, needsYouCount: 4, activeAgentsCount: 4, upcomingRemindersCount: 1, syncedAt: 1700000000000 }
								}
							}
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
		expect(saved.uiWiring.components?.map((c) => c.component).sort()).toEqual([
			'packages/reports/src/built/components/PageHeading.svelte',
			'packages/reports/src/built/components/StatusCard.svelte',
			pagePath
		]);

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
		const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
		const cardPath = 'packages/reports/src/built/components/AgentCard.svelte';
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
		expect(repairPayload.issues.some((i) => i.includes('must compose catalog component PageHeading'))).toBe(
			true
		);
		expect(repairPayload.bindings).toEqual(
			expect.arrayContaining([expect.objectContaining({ component: cardPath, prop: 'openChat' })])
		);
	}));

test('save-plan embeds scoped page design without shell chrome, shell design without page content, and buildStep falls back to manifest for older plans', () =>
	withTempRepo(async (repo) => {
		const { root } = repo;
		const { createHash } = await import('node:crypto');
		const { wireStep } = await import('../src/commands/development-tooling/factory-command/uiWiringRun');
		const { uiStates } = await import('../src/commands/development-tooling/factory-command/uiWiringPlan');
		const framedHtml = [
			'<!doctype html><html><head><style>',
			'.topbar{background:#f2efe3}.sidebar{width:216px}.preview-head h1{font-size:30px}',
			'@scope (.design-page){main .ny-grid{display:grid;gap:20px}@media (max-width:560px){main .ny-grid{gap:12px}}}',
			'</style></head><body><div class="shell">',
			'<header class="topbar"><button id="account-btn"><span class="avatar">A</span></button></header>',
			'<div class="body-row"><nav class="sidebar"></nav>',
			'<div class="content design-page" data-page-content="Agents"><main class="ny"><h1 class="ny-title" id="ny-title">Agents</h1><button id="go">Go</button><ul class="ny-grid"><li>Sample</li></ul></main></div>',
			'<button id="chief-btn" class="chief-btn">Chief</button></div></div></body></html>'
		].join('\n');
		const shellHtml = [
			'<!doctype html><html><head><style>',
			'html,body{width:1440px;height:900px;overflow:hidden;background:#f2efe3;color:#0d1a26;font:15px/1.4 sans-serif}',
			'.shell{display:flex;height:100%}.topbar{height:60px}.scope-btn{border:0;background:transparent;font:600 13px/1 inherit}.acct-btn{border:0;background:transparent;font:500 14px/1 inherit}.chief-btn{border:0;background:#111b2d;color:#fff;font:600 14px/1 inherit}.preview-head h1{font-size:30px}.pcard{padding:18px}',
			'</style></head><body><div class="shell">',
			'<header class="topbar">Top</header><div class="body-row"><nav class="sidebar">Nav</nav>',
			'<main class="content"><div class="preview-head"><h1>Home</h1></div><div class="preview-grid"><div class="pcard">Sample</div></div></main>',
			'<button id="chief-btn">Chief</button></div></div></body></html>'
		].join('\n');
		for (const vp of ['desktop', 'tablet', 'phone']) {
			write(root, `artboards/Agents-${vp}.html`, framedHtml);
			write(root, `artboards/HubPagesShell-${vp}.html`, shellHtml);
		}
		write(
			root,
			'manifests/Agents.json',
			JSON.stringify({
				version: 2,
				page: 'Agents',
				artboards: ['desktop', 'tablet', 'phone'].map((viewport) => ({
					name: `Agents: ${viewport}`,
					viewport,
					path: `artboards/Agents-${viewport}.html`
				}))
			})
		);
		write(
			root,
			'manifests/HubPagesShell.json',
			JSON.stringify({
				version: 2,
				page: 'HubPagesShell',
				artboards: ['desktop', 'tablet', 'phone'].map((viewport) => ({
					name: `HubPagesShell: ${viewport}`,
					viewport,
					path: `artboards/HubPagesShell-${viewport}.html`
				}))
			})
		);
		write(root, 'designs/factories/CartFactory/factory.json', JSON.stringify({ name: 'CartFactory', steps: [{ id: 'open-cart', inputs: ['go'], outputs: [] }] }));
		write(root, 'output/built-factories/CartFactory/steps/open-cart/open-cart.ts', 'export async function executeOpenCart(input){return {ok:Boolean(input.go)}}\n');
		const cfg = { root, outDir: join(root, 'artifacts'), mock: true, spec: { name: 'UIPlanFactory', steps: [] } } as never;
		const ctx = { bag: {}, tally: { tokenCalls: [] }, receipts: [] } as never;
		const saveLoaded = wireStep(cfg, ctx, { uiProjectRoot: root } as never, 'save-plan')({
			fn: async () => ({ 'plan.json': JSON.stringify({ name: 'SamplePage' }) })
		} as never);
		const pageOut = (await saveLoaded.fn(
			{
				'validated target name': 'SamplePage',
				kind: 'page',
				manifestPath: 'manifests/Agents.json',
				domElements: [{ tag: 'button', selector: '#go', label: 'Go' }],
				uiWiring: {
					bindings: [{ kind: 'action', selector: '#go', label: 'Go', component: 'src/pages/SamplePage.svelte', prop: 'go', factory: 'CartFactory', step: 'open-cart', port: 'go' }],
					states: uiStates.map((name) => ({ name, when: name, shows: name }))
				}
			},
			{ 'filesystem.write-plan': async () => ({ ok: true }) }
		)) as { uiWiring: { design?: Array<{ viewport: string; html: string; css: string }>; issues: string[] } };
		expect(pageOut.uiWiring.issues).toEqual([]);
		expect(pageOut.uiWiring.design?.map((d) => d.viewport)).toEqual(['desktop', 'tablet', 'phone']);
		expect(pageOut.uiWiring.design?.[0].html).toContain('class="ny-grid"');
		expect(pageOut.uiWiring.design?.[0].html).not.toContain('topbar');
		expect(pageOut.uiWiring.design?.[0].html).not.toContain('chief-btn');
		expect(pageOut.uiWiring.design?.[0].css).toContain('main .ny-grid');
		expect(pageOut.uiWiring.design?.[0].css).not.toContain('.topbar');

		const shellOut = (await saveLoaded.fn(
			{
				'validated target name': 'HubPagesShell',
				kind: 'component',
				manifestPath: 'manifests/HubPagesShell.json',
				domElements: [{ tag: 'button', selector: '#chief-btn', label: 'Chief' }],
				uiWiring: {
					bindings: [{ kind: 'action', selector: '#chief-btn', label: 'Chief', component: 'src/components/HubPagesShell.svelte', prop: 'chief', factory: 'ui-local', step: 'chief', port: 'chief', apiRequest: 'local only' }],
					states: uiStates.map((name) => ({ name, when: name, shows: name }))
				}
			},
			{ 'filesystem.write-plan': async () => ({ ok: true }) }
		)) as { uiWiring: { design?: Array<{ viewport: string; html: string; css: string }> } };
		expect(shellOut.uiWiring.design?.map((d) => d.viewport)).toEqual(['desktop', 'tablet', 'phone']);
		expect(shellOut.uiWiring.design?.[0].html).toContain('class="topbar"');
		expect(shellOut.uiWiring.design?.[0].html).not.toContain('preview-grid');
		expect(shellOut.uiWiring.design?.[0].css).toContain('.topbar');
		expect(shellOut.uiWiring.design?.[0].css).not.toContain('.pcard');
		// (A) Shell root gets full viewport height instead of html,body fixed height
		expect(shellOut.uiWiring.design?.[0].css).toContain('min-height:100vh');
		expect(shellOut.uiWiring.design?.[0].css).not.toContain('html,body{');
		// (C) Invalid `font: ... inherit` shorthand is expanded and button selectors are scoped to beat global button defaults
		expect(shellOut.uiWiring.design?.[0].css).not.toMatch(/font:\s*\d+\s+[0-9.]+px(?:\/[0-9.]+)?\s+inherit/);
		expect(shellOut.uiWiring.design?.[0].css).toContain('font-family:inherit');
		expect(shellOut.uiWiring.design?.[0].css).toContain('.shell button.chief-btn');
		expect(shellOut.uiWiring.design?.[0].css).toContain('.shell button.acct-btn');
		// Topbar resets global workspace-0.css min-height:105px / hub.css min-height:84px so height:60px wins
		expect(shellOut.uiWiring.design?.[0].css).toContain('.shell header.topbar{min-height:0;');

		// Old plan without uiWiring.design still parses and receives design at build time via manifestPath
		const { design: _omitted, ...legacyWiring } = pageOut.uiWiring;
		const legacyPlanJson = JSON.stringify({ name: 'SamplePage', uiWiring: legacyWiring });
		write(root, 'plans/plan.json', legacyPlanJson);
		repo.git('add', '-f', '.');
		repo.git('commit', '-qm', 'legacy plan');
		const commit = repo.git('rev-parse', 'HEAD');
		const planSha256 = createHash('sha256').update(legacyPlanJson).digest('hex');
		const buildCfg = { root, outDir: join(root, 'build-artifacts'), mock: true, spec: { name: 'UIBuildFactory', steps: [] } } as never;
		const buildCtx = { bag: { planCommit: commit, manifestPath: 'manifests/Agents.json' }, tally: { tokenCalls: [] }, receipts: [] } as never;
		let buildPrompt = '';
		const buildLoaded = wireStep(buildCfg, buildCtx, { uiProjectRoot: root } as never, 'code-part')({
			fn: async (_input: Record<string, unknown>, deps: Record<string, unknown>) => {
				const model = deps.model as (req: Record<string, unknown>) => Promise<Record<string, unknown>>;
				return model({ systemPrompt: 'BUILD' });
			}
		} as never);
		await buildLoaded.fn(
			{ name: 'SamplePage', planCommit: commit, planPath: 'plans/plan.json', planSha256 },
			{
				model: async (req: Record<string, unknown>) => {
					buildPrompt = String(req.systemPrompt ?? '');
					return {
						'ui-part-code': JSON.stringify({
							files: [
								{
									path: 'src/pages/SamplePage.svelte',
									content: `<script lang="ts">import type { SamplePageProps } from './SamplePage.types';let {go}: SamplePageProps = $props();</script><main class="ny"><ul class="ny-grid"></ul><button type="button" data-action="go" onclick={go}>Go</button></main><style>main .ny-grid{display:grid}</style>`
								}
							]
						})
					};
				}
			}
		);
		expect(buildPrompt).toContain('class="ny-grid"');
		expect(buildPrompt).toContain('main .ny-grid');
	}));

test('designFramingIssues rejects page designs with duplicate sidebar/topbar or dark theme outside HubPagesShell', async () => {
	const { designFramingIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringDesign'
	);
	const darkWithChrome = [
		{
			viewport: 'desktop' as const,
			html: '<main><div class="topbar">Top</div><div class="shell"><aside class="side">Side</aside></div></main>',
			css: 'main{--hx-color-background:#0d1a26;--hx-color-surface:#101f2d}'
		}
	];
	const badIssues = designFramingIssues('ProjectComponentDetail', 'page', darkWithChrome);
	expect(badIssues.some((i) => /sidebar|top bar/i.test(i))).toBe(true);
	expect(badIssues.some((i) => /dark theme/i.test(i))).toBe(true);
	// Shell itself is allowed to have topbar/sidebar; framed light page passes
	expect(designFramingIssues('HubPagesShell', 'component', darkWithChrome)).toEqual([]);
	const cleanLightPage = [
		{
			viewport: 'desktop' as const,
			html: '<main class="ny"><h1 id="ny-title">Agents</h1><ul class="ny-grid"></ul></main>',
			css: 'main.ny{--ny-bg:var(--hx-color-background,#f2efe3);color-scheme:light;background:var(--ny-bg)}@media (prefers-color-scheme: dark){main.ny{color-scheme:dark}}'
		}
	];
	expect(designFramingIssues('HubAgentsPage', 'page', cleanLightPage)).toEqual([]);
	// Light design with injected shared appStyleTokens (:root dark default overridden by later light rules) passes
	const lightWithSharedTokens = [
		{
			viewport: 'desktop' as const,
			html: '<main class="ny"><h1 id="ny-title">Components</h1></main>',
			css: [
				':root{--hx-color-background:#0d1a26;--hx-color-surface:#101f2d}',
				':root[data-theme="light"]{--hx-color-background:#f2efe3;--hx-color-surface:#fafcfe}',
				'body{background:#f2efe3}main{--hx-color-background:#f2efe3;--hx-color-surface:#fafcfe}'
			].join('\n')
		}
	];
	expect(designFramingIssues('ProjectComponents', 'page', lightWithSharedTokens)).toEqual([]);
	// Old dark ProjectPageDetail design (dark tokens with no light override) is still rejected
	const oldDarkDetail = [
		{
			viewport: 'desktop' as const,
			html: '<main><h1>Page</h1></main>',
			css: 'main{--hx-color-background:#0d1a26;--hx-color-surface:#101f2d;background:var(--hx-color-background)}'
		}
	];
	expect(designFramingIssues('ProjectPageDetail', 'page', oldDarkDetail).some((i) => /dark theme/i.test(i))).toBe(true);
});

test('coverage skips redundant Unmapped action for plain <a> links already bound as route, but flags unbound links', async () => {
	const { coverage, uiStates } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPlan'
	);
	const comp = 'packages/reports/src/built/pages/ProjectComponentsPage.svelte';
	const states = uiStates.map((name) => ({ name, when: name, shows: name }));
	const issues: string[] = [];
	coverage(
		[
			{ kind: 'action', selector: 'a.tile', label: 'a.tile' },
			{ kind: 'route', selector: 'a.tile', label: 'Component tile' },
			{ kind: 'action', selector: 'a[href="/projects/:id/parts/pages"]', label: 'Pages' },
			{ kind: 'action', selector: 'a#unbound-link', label: 'Unbound' }
		],
		{
			bindings: [
				{ kind: 'route', selector: 'a.tile', label: 'Component tile', component: comp, prop: 'openPart', factory: 'route', step: '/projects/:id/parts/components/:partId', port: 'navigate', route: '/projects/:id/parts/components/:partId' },
				{ kind: 'route', selector: 'a[href="/projects/:id/parts/pages"]', label: 'Pages', component: comp, prop: 'openPages', factory: 'route', step: '/projects/:id/parts/pages', port: 'navigate', route: '/projects/:id/parts/pages' }
			],
			states
		},
		issues
	);
	expect(issues.some((i) => i.includes('a.tile'))).toBe(false);
	expect(issues.some((i) => i.includes('parts/pages'))).toBe(false);
	expect(issues).toContain('Unmapped action a#unbound-link (Unbound)');
	const tabIssues: string[] = [];
	coverage(
		[
			{ kind: 'action', selector: 'a.active', label: 'a.active' },
			{ kind: 'action', selector: 'a.ex-tab-active', label: 'a.ex-tab-active' },
			{ kind: 'action', selector: 'a.ex-crumb-current', label: 'a.ex-crumb-current' }
		],
		{ bindings: [], states },
		tabIssues
	);
	expect(tabIssues).toEqual([]);
});

test('fixtureRowShapeIssues rejects unknown row fields against typed operation result and fieldPropShape keeps exact typed fields', async () => {
	const { fixtureRowShapeIssues, fieldPropShape } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPropShapes'
	);
	const { instruction } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringRunPrompts'
	);
	const page = 'packages/reports/src/built/pages/HubAgentsPage.svelte';
	const card = 'packages/reports/src/components/projects-sessions/hub-home/HubAgentCard.svelte';
	const agentsBinding = {
		kind: 'field' as const,
		selector: 'ul.ny-grid',
		label: 'Agents',
		component: page,
		prop: 'agents',
		factory: 'ReadAgents',
		step: 'read-agents',
		port: 'agents',
		apiRequest: 'GET /api/agents',
		module: 'designs/factories/ReadAgents/factory.json',
		moduleSha256: null,
		definitionSha256: null
	};
	const cardBinding = {
		kind: 'field' as const,
		selector: 'main .ny-grid',
		label: 'HubAgentCard',
		component: card,
		prop: 'agent',
		factory: 'ui-local',
		step: 'agent',
		port: 'agent',
		apiRequest: 'local only',
		module: 'ui-local',
		moduleSha256: null,
		definitionSha256: null
	};
	const badPlan = {
		version: 1 as const,
		target: 'HubAgentsPage',
		inventory: [],
		bindings: [agentsBinding, cardBinding],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Agents',
				fixtureProps: {
					[page]: { agents: [{ id: 'a1', title: 'Triage', status: 'Running', project: 'Harness', kind: 'Agent' }] },
					[card]: { agent: { id: 'a1', title: 'Triage' } }
				}
			}
		],
		issues: []
	};
	const badIssues = fixtureRowShapeIssues(process.cwd(), badPlan);
	expect(badIssues.some((i) => i.includes('"title"'))).toBe(true);
	expect(badIssues.some((i) => i.includes('"status"'))).toBe(true);
	expect(badIssues.some((i) => i.includes(card) && i.includes('"title"'))).toBe(true);
	const shape = fieldPropShape(badPlan, agentsBinding, process.cwd());
	expect(shape.fields.map((f) => f.name)).toContain('currentTask');
	expect(shape.fields.map((f) => f.name)).not.toContain('title');
	const goodPlan = {
		...badPlan,
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Agents',
				fixtureProps: {
					[page]: { agents: [{ id: 'a1', name: 'Astra', state: 'running', machine: 'mac', model: 'opus', currentTask: 'Triage' }] },
					[card]: { agent: { id: 'a1', name: 'Astra', state: 'running', currentTask: 'Triage' } }
				}
			}
		]
	};
	expect(fixtureRowShapeIssues(process.cwd(), goodPlan)).toEqual([]);
	const prompt = instruction(process.cwd(), { kind: 'page', 'target name': 'HubAgentsPage', domElements: [] }, [agentsBinding, cardBinding]);
	expect(prompt).toContain('currentTask');
	expect(prompt).toContain('AgentSummary');
	// TaskDetail scalar props with port="task" remain scalar, not TaskSummary objects
	const taskDetailProp = {
		...agentsBinding,
		component: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte',
		prop: 'status',
		factory: 'ReadTaskDetail',
		step: 'read-task-detail',
		port: 'task',
		apiRequest: 'GET /api/tasks/:id'
	};
	expect(fieldPropShape({ ...goodPlan, bindings: [taskDetailProp] }, taskDetailProp, process.cwd()).kind).toBe('scalar');
	const askTitleProp = {
		...agentsBinding,
		component: 'packages/reports/src/built/components/PageHeading.svelte',
		prop: 'title',
		factory: 'ReadOpenAsks',
		step: 'read-open-asks',
		port: 'asks',
		apiRequest: 'GET /api/needs-you'
	};
	expect(fieldPropShape({ ...goodPlan, bindings: [askTitleProp] }, askTitleProp, process.cwd()).kind).toBe('scalar');
});

test('row-parameterized routes are rejected on filter/tab controls and allowed on row tiles', async () => {
	const { rowRouteIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPlan'
	);
	const issues = rowRouteIssues([
		{ kind: 'route', selector: 'button#pg-all-factories', label: 'All factories', step: '/projects/:id/parts/factories/:partid', route: '/projects/:id/parts/factories/:partid' },
		{ kind: 'route', selector: 'button.filter-btn', label: 'Reads', step: '/projects/:id/parts/factories/:partid', route: '/projects/:id/parts/factories/:partid' },
		{ kind: 'route', selector: 'a.tile', label: 'Open factory', step: '/projects/:id/parts/factories/:partid', route: '/projects/:id/parts/factories/:partid' },
		{ kind: 'route', selector: 'a.ex-tab-active', label: 'Factories', step: '/projects/:id/parts/factories', route: '/projects/:id/parts/factories' }
	]);
	expect(issues.some((i) => i.includes('All factories'))).toBe(true);
	expect(issues.some((i) => i.includes('Reads'))).toBe(true);
	expect(issues.some((i) => i.includes('a.tile'))).toBe(false);
	expect(issues.some((i) => i.includes('ex-tab-active'))).toBe(false);
});

test('designFramingIssues flags internal wording and operation names in prose but allows factory names in row tiles', async () => {
	const { designFramingIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringDesign'
	);
	const leaky = [
		{
			viewport: 'desktop' as const,
			html: '<main><p class="lede">Loaded from ReadRegistry without page-shaped factories or screenshot wells.</p></main>',
			css: 'main{background:#f2efe3}'
		}
	];
	const bad = designFramingIssues('ProjectFactories', 'page', leaky);
	expect(bad.some((i) => i.includes('ReadRegistry'))).toBe(true);
	expect(bad.some((i) => i.includes('page-shaped'))).toBe(true);
	expect(bad.some((i) => i.includes('screenshot wells'))).toBe(true);
	const cleanTiles = [
		{
			viewport: 'desktop' as const,
			html: '<main><h1>Factories</h1><p class="ny-summary">Operations for this project</p><div class="grid"><a class="factory-card"><h2>ReadAgents</h2><p>Reads live agents</p></a><a class="factory-card"><h2>ControlTask</h2><p>Controls a task</p></a></div></main>',
			css: 'main{background:#f2efe3}'
		}
	];
	expect(designFramingIssues('ProjectFactories', 'page', cleanTiles)).toEqual([]);
	const factoryDetailClean = [
		{
			viewport: 'desktop' as const,
			html: '<main><nav class="crumbs"><a>Factories</a> / ReadTasks</nav><h1>ReadTasks</h1><p class="ny-summary">Reads tasks for the signed-in owner.</p></main>',
			css: 'main{background:#f2efe3}'
		}
	];
	expect(designFramingIssues('ProjectFactoryDetail', 'page', factoryDetailClean)).toEqual([]);
	const factoryDetailLeaky = [
		{
			viewport: 'desktop' as const,
			html: '<main><h1>ReadTasks</h1><p class="ny-summary">Loaded via ReadPartDetail and ReadRegistry.</p></main>',
			css: 'main{background:#f2efe3}'
		}
	];
	expect(designFramingIssues('ProjectFactoryDetail', 'page', factoryDetailLeaky).some((i) => i.includes('ReadPartDetail'))).toBe(true);
});

test('uiLocalDataIssues rejects ui-local on data collections/records while allowing headings and filter actions', async () => {
	const { uiLocalDataIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPlan'
	);
	const issues = uiLocalDataIssues([
		{ kind: 'field', component: 'packages/reports/src/components/projects-sessions/hub-home/HubHomeBoardCards.svelte', prop: 'cards', factory: 'ui-local' },
		{ kind: 'field', component: 'packages/reports/src/components/projects-sessions/hub-home/HubHomePlans.svelte', prop: 'plans', factory: 'ui-local' },
		{ kind: 'field', component: 'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte', prop: 'items', factory: 'ui-local' },
		{ kind: 'field', component: 'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte', prop: 'title', factory: 'ui-local' },
		{ kind: 'field', component: 'packages/reports/src/built/components/shared-primitives/CardFrame.svelte', prop: 'heading', factory: 'ui-local' },
		{ kind: 'action', component: 'packages/reports/src/built/pages/HubVaultPage.svelte', prop: 'pending', factory: 'ui-local' }
	]);
	expect(issues.some((i) => i.includes('HubHomeBoardCards.svelte.cards'))).toBe(true);
	expect(issues.some((i) => i.includes('HubHomePlans.svelte.plans'))).toBe(true);
	expect(issues.some((i) => i.includes('ExplorerCaptureGallery.svelte.items'))).toBe(true);
	expect(issues.some((i) => i.includes('SectionHeading'))).toBe(false);
	expect(issues.some((i) => i.includes('CardFrame'))).toBe(false);
	expect(issues.some((i) => i.includes('HubVaultPage'))).toBe(false);
});

test('fixtureRowShapeIssues rejects unknown fields on single records and empty collections in populated state', async () => {
	const { fixtureRowShapeIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPropShapes'
	);
	const comp = 'packages/reports/src/built/pages/ProjectComponentDetailPage.svelte';
	const partBinding = {
		kind: 'field' as const,
		selector: 'main',
		label: 'Component detail',
		component: comp,
		prop: 'part',
		factory: 'ReadPartDetail',
		step: 'read-part-detail',
		port: 'part',
		apiRequest: 'GET /api/projects/:projectId/parts/components/:partId',
		module: 'designs/factories/ReadPartDetail/factory.json',
		moduleSha256: null,
		definitionSha256: null
	};
	const gallery = 'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';
	const galleryBinding = {
		...partBinding,
		selector: 'section.capture-gallery',
		label: 'ExplorerCaptureGallery',
		component: gallery,
		prop: 'items',
		port: 'screenshots'
	};
	const issues = fixtureRowShapeIssues(process.cwd(), {
		bindings: [partBinding, galleryBinding],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Component detail',
				fixtureProps: {
					[comp]: { part: { id: 'c1', name: 'CardFrame', disabled: false, offline: false } },
					[gallery]: { items: [] }
				}
			}
		]
	});
	expect(issues.some((i) => i.includes('"disabled"'))).toBe(true);
	expect(issues.some((i) => i.includes('"offline"'))).toBe(true);
	expect(issues.some((i) => i.includes('populated') && i.includes('items') && i.includes('non-empty'))).toBe(true);
});

test('fixtureRowShapeIssues fails on unresolved operation types, wrong overview fields, mismatched list kinds, and placeholder screenshots', async () => {
	const { fixtureRowShapeIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPropShapes'
	);
	const partsPage = 'packages/reports/src/built/pages/ProjectPartsPage.svelte';
	const compsPage = 'packages/reports/src/built/pages/ProjectComponentsPage.svelte';
	const gallery = 'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';
	const issues = fixtureRowShapeIssues(process.cwd(), {
		target: 'ProjectComponents',
		bindings: [
			{
				kind: 'field',
				selector: 'main .registry',
				label: 'Registry',
				component: partsPage,
				prop: 'registry',
				factory: 'ReadRegistry',
				step: 'read-registry',
				port: 'registry',
				apiRequest: 'GET /api/projects/:projectId/registry',
				module: 'designs/factories/ReadRegistry/factory.json',
				moduleSha256: null,
				definitionSha256: null
			},
			{
				kind: 'field',
				selector: 'main .overview',
				label: 'Overview',
				component: partsPage,
				prop: 'overview',
				factory: 'ReadPartsOverview',
				step: 'read-parts-overview',
				port: 'overview',
				apiRequest: 'GET /api/projects/:id/parts/overview',
				module: 'designs/factories/ReadPartsOverview/factory.json',
				moduleSha256: null,
				definitionSha256: null
			},
			{
				kind: 'field',
				selector: 'ul.tiles',
				label: 'Components',
				component: compsPage,
				prop: 'components',
				factory: 'ReadPartsList',
				step: 'read-parts-list',
				port: 'components',
				apiRequest: 'GET /api/projects/:projectId/parts/components',
				module: 'designs/factories/ReadPartsList/factory.json',
				moduleSha256: null,
				definitionSha256: null
			},
			{
				kind: 'field',
				selector: 'section.capture-gallery',
				label: 'Gallery',
				component: gallery,
				prop: 'items',
				factory: 'ReadPartDetail',
				step: 'read-part-detail',
				port: 'screenshots',
				apiRequest: 'GET /api/projects/:projectId/parts/components/:partId',
				module: 'designs/factories/ReadPartDetail/factory.json',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Loaded parts',
				fixtureProps: {
					[partsPage]: {
						registry: { parts: 2 },
						overview: { granted: true, actorId: 'u1', outgoingDrafts: [], controlled: true }
					},
					[compsPage]: {
						components: [{ id: 'p1', title: 'Home', kind: 'page' }]
					},
					[gallery]: {
						items: [{ hasCapture: true, status: 'available' }]
					}
				}
			}
		]
	});
	expect(issues.some((i) => i.includes('ReadRegistry') && i.includes('no resolved typed result'))).toBe(true);
	expect(issues.some((i) => i.includes('"granted"'))).toBe(true);
	expect(issues.some((i) => i.includes('kind') && i.includes('component'))).toBe(true);
	expect(issues.some((i) => i.includes('image source'))).toBe(true);
	// Also resolves Explorer operations by factory name even when apiRequest is "local only"
	const localOnlyIssues = fixtureRowShapeIssues(process.cwd(), {
		target: 'ProjectParts',
		bindings: [
			{
				kind: 'field',
				selector: 'main .overview',
				label: 'Overview',
				component: partsPage,
				prop: 'overview',
				factory: 'ReadPartsOverview',
				step: 'read-parts-overview',
				port: 'overview',
				apiRequest: 'local only',
				module: 'designs/factories/ReadPartsOverview/factory.json',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Overview',
				fixtureProps: {
					[partsPage]: { overview: { granted: true, actorId: 'u1', outgoingDrafts: [] } }
				}
			}
		]
	});
	expect(localOnlyIssues.some((i) => i.includes('"granted"'))).toBe(true);
});

test('single-row cards reject array fixtures, self-links are rejected, PersonalAgentSummary mismatches AgentSummary, and pages forbid SectionHeading/CardFrame', async () => {
	const { fixtureRowShapeIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPropShapes'
	);
	const { selfRouteIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPlan'
	);
	const { typedCatalogue, typedPropIssue } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringTypedBind'
	);
	const { isShellChromeSelector } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringGuard'
	);
	const { compositionIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringComposition'
	);
	const taskCard = 'packages/reports/src/built/components/TaskCard.svelte';
	const arrayCardIssues = fixtureRowShapeIssues(process.cwd(), {
		target: 'HubTasksPage',
		bindings: [
			{
				kind: 'field',
				selector: 'main .ny-grid',
				label: 'TaskCard',
				component: taskCard,
				prop: 'task',
				factory: 'ReadTasks',
				step: 'read-tasks',
				port: 'tasks',
				apiRequest: 'GET /api/tasks',
				module: 'designs/factories/ReadTasks/factory.json',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Task card',
				fixtureProps: {
					[taskCard]: { task: [{ id: 't1', title: 'Fix', status: 'in_progress' }] }
				}
			}
		]
	});
	expect(arrayCardIssues.some((i) => i.includes('single') && i.includes('not an array'))).toBe(true);
	const objectCardIssues = fixtureRowShapeIssues(process.cwd(), {
		target: 'HubTasksPage',
		bindings: [
			{
				kind: 'field',
				selector: 'main .ny-grid',
				label: 'TaskCard',
				component: taskCard,
				prop: 'task',
				factory: 'ReadTasks',
				step: 'read-tasks',
				port: 'tasks',
				apiRequest: 'GET /api/tasks',
				module: 'designs/factories/ReadTasks/factory.json',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Task card',
				fixtureProps: {
					[taskCard]: { task: { id: 't1', title: 'Fix', status: 'in_progress' } }
				}
			}
		]
	});
	expect(objectCardIssues).toEqual([]);
	const selfIssues = selfRouteIssues('HubPlansPage', [
		{ kind: 'route', selector: 'button#pg-open-steps', label: 'Open steps', step: '/plans', route: '/plans' },
		{ kind: 'route', selector: 'a#pg-tasks', label: 'Tasks', step: '/tasks', route: '/tasks' }
	]);
	expect(selfIssues.some((i) => i.includes('/plans') && i.includes('itself'))).toBe(true);
	expect(selfIssues.some((i) => i.includes('/tasks'))).toBe(false);
	const cat = typedCatalogue(process.cwd());
	if (!cat || 'error' in cat) throw new Error('expected hub catalogue');
	const agentPropErr = typedPropIssue(process.cwd(), cat.catalogue, {
		kind: 'field',
		component: 'packages/reports/src/components/projects-sessions/hub-home/HubAgentCard.svelte',
		prop: 'agent',
		port: 'agents',
		factory: 'ReadAgents',
		step: 'read-agents',
		apiRequest: 'GET /api/agents'
	});
	expect(agentPropErr).toContain('incompatible');
	expect(
		typedPropIssue(process.cwd(), cat.catalogue, {
			kind: 'field',
			component: 'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte',
			prop: 'items',
			port: 'part',
			factory: 'ReadPartDetail',
			step: 'read-part-detail',
			apiRequest: 'GET /api/projects/:projectId/parts/components/:partId'
		})
	).toBeNull();
	expect(isShellChromeSelector('a')).toBe(true);
	expect(isShellChromeSelector('button')).toBe(true);
	expect(isShellChromeSelector('a.tile')).toBe(false);
	const compIssues = compositionIssues('HubTasksPage', [
		{
			kind: 'field',
			selector: 'h1',
			label: 'Title',
			component: 'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte',
			prop: 'title',
			factory: 'ui-local',
			step: 'title',
			port: 'title'
		},
		{
			kind: 'field',
			selector: 'main',
			label: 'Frame',
			component: 'packages/reports/src/built/components/shared-primitives/CardFrame.svelte',
			prop: 'heading',
			factory: 'ui-local',
			step: 'heading',
			port: 'heading'
		}
	]);
	expect(compIssues.some((i) => i.includes('SectionHeading') && i.includes('CardFrame'))).toBe(true);
	// 1. Legacy .hh-topbar/.hs-sidebar wrapping .design-page is rejected by designFramingIssues
	const { designFramingIssues, resolveUiWiringDesign } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringDesign'
	);
	const legacyHtml =
		'<!doctype html><html><body><header class="hh-topbar">Top</header><aside class="hs-sidebar">Side</aside><div class="hs-content design-page"><main><h1>Reminders</h1></main></div></body></html>';
	const legacyDesign = resolveUiWiringDesign(
		process.cwd(),
		{ manifest: { page: 'HubRemindersPage', artboards: [{ viewport: 'desktop', html: legacyHtml }] } },
		'HubRemindersPage'
	);
	expect(designFramingIssues('HubRemindersPage', 'page', legacyDesign).some((i) => i.includes('sidebar or top bar'))).toBe(true);
	// 2. Non-ISO *At fields are rejected in fixtureRowShapeIssues, ISO-8601 passes
	const nonIsoIssues = fixtureRowShapeIssues(process.cwd(), {
		target: 'HubTasksPage',
		bindings: [
			{
				kind: 'field',
				selector: 'main .ny-grid',
				label: 'TaskCard',
				component: taskCard,
				prop: 'task',
				factory: 'ReadTasks',
				step: 'read-tasks',
				port: 'tasks',
				apiRequest: 'GET /api/tasks',
				module: 'designs/factories/ReadTasks/factory.json',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Task card',
				fixtureProps: {
					[taskCard]: { task: { id: 't1', title: 'Fix', status: 'in_progress', updatedAt: 'Today 09:00' } }
				}
			}
		]
	});
	expect(nonIsoIssues.some((i) => i.includes('updatedAt') && i.includes('ISO-8601'))).toBe(true);
	// 3. ProjectComponents populated state requires at least one real ExplorerRecordedPreview
	const compsPage = 'packages/reports/src/built/pages/ProjectComponentsPage.svelte';
	const nullPreviewIssues = fixtureRowShapeIssues(process.cwd(), {
		target: 'ProjectComponents',
		bindings: [
			{
				kind: 'field',
				selector: 'ul.tiles',
				label: 'Components',
				component: compsPage,
				prop: 'components',
				factory: 'ReadPartsList',
				step: 'read-parts-list',
				port: 'components',
				apiRequest: 'GET /api/projects/:projectId/parts/components',
				module: 'designs/factories/ReadPartsList/factory.json',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Components',
				fixtureProps: {
					[compsPage]: {
						components: [{ id: 'c1', unitId: 'u1', title: 'PageHeading', kind: 'component', preview: null }]
					}
				}
			}
		]
	});
	expect(nullPreviewIssues.some((i) => i.includes('ExplorerRecordedPreview'))).toBe(true);
	// ProjectPages (ExplorerPageSummary has no preview field) must NOT require preview
	const pagesPage = 'packages/reports/src/built/pages/ProjectPagesPage.svelte';
	const pagesClean = fixtureRowShapeIssues(process.cwd(), {
		target: 'ProjectPages',
		bindings: [
			{
				kind: 'field',
				selector: 'ul.tiles',
				label: 'Pages',
				component: pagesPage,
				prop: 'parts',
				factory: 'ReadPartsList',
				step: 'read-parts-list',
				port: 'pages',
				apiRequest: 'GET /api/projects/:projectId/parts/pages',
				module: 'designs/factories/ReadPartsList/factory.json',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Pages',
				fixtureProps: {
					[pagesPage]: { parts: [{ id: 'p1', route: '/tasks', title: 'Tasks', summary: 'Task list' }] }
				}
			}
		]
	});
	expect(pagesClean).toEqual([]);
});

test('Settings v13 plan fails closed on /api/hub-home snapshot, local-only server reads, and unresolved read types', async () => {
	const { typedCatalogue, typedBindingIssue } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringTypedBind'
	);
	const { fixtureRowShapeIssues } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringPropShapes'
	);
	const cat = typedCatalogue(process.cwd());
	if (!cat || 'error' in cat) throw new Error('expected hub catalogue');
	const page = 'packages/reports/src/built/pages/HubSettingsPage.svelte';
	const settingsBindings = [
		{ kind: 'field' as const, selector: 'main .settings-row:nth-of-type(1)', label: 'Account session', component: page, prop: 'session', factory: 'ReadSession', step: 'read-session', port: 'request', apiRequest: 'local only', module: 'designs/factories/ReadSession/factory.json', moduleSha256: null, definitionSha256: null },
		{ kind: 'field' as const, selector: 'main .settings-row:nth-of-type(2)', label: 'Connected devices', component: page, prop: 'devices', factory: 'ReadDevices', step: 'read-devices', port: 'request', apiRequest: 'local only', module: 'designs/factories/ReadDevices/factory.json', moduleSha256: null, definitionSha256: null },
		{ kind: 'field' as const, selector: 'main .settings-row:nth-of-type(3)', label: 'Linked computers', component: page, prop: 'computers', factory: 'ReadComputers', step: 'read-computers', port: 'request', apiRequest: 'local only', module: 'designs/factories/ReadComputers/factory.json', moduleSha256: null, definitionSha256: null },
		{ kind: 'field' as const, selector: 'main .settings-row:nth-of-type(4)', label: 'Usage quota', component: page, prop: 'quota', factory: 'ReadQuota', step: 'read-quota', port: 'quota', apiRequest: 'GET /api/hub-home', module: 'designs/factories/ReadQuota/factory.json', moduleSha256: null, definitionSha256: null },
		{ kind: 'field' as const, selector: 'main .settings-row:nth-of-type(5)', label: 'Projects list', component: page, prop: 'projects', factory: 'ListProjects', step: 'list-projects', port: 'request', apiRequest: 'local only', module: 'designs/factories/ListProjects/factory.json', moduleSha256: null, definitionSha256: null }
	];
	const bindIssues = settingsBindings
		.map((b) => typedBindingIssue(cat.catalogue, b))
		.filter((x): x is string => Boolean(x));
	expect(bindIssues.some((i) => i.includes('/api/hub-home') && i.includes('forbidden'))).toBe(true);
	for (const op of ['ReadSession', 'ReadDevices', 'ReadComputers', 'ListProjects']) {
		expect(bindIssues.some((i) => i.includes(op) && i.includes('local only')), op).toBe(true);
	}
	// POST /api/hub-home/chat stays allowed
	expect(
		typedBindingIssue(cat.catalogue, {
			kind: 'action',
			component: 'packages/reports/src/built/components/AgentCard.svelte',
			prop: 'openChat',
			port: 'agentId',
			factory: 'OpenAgentChat',
			step: 'open-agent-chat',
			apiRequest: 'POST /api/hub-home/chat'
		})
	).toBeNull();
	const shapeIssues = fixtureRowShapeIssues(process.cwd(), {
		target: 'HubSettingsPage',
		bindings: settingsBindings,
		states: [
			{
				name: 'populated',
				when: 'Loaded',
				shows: 'Settings',
				fixtureProps: {
					[page]: {
						session: { actorId: 'sam-example', name: 'Sam Example', initial: 'S' },
						devices: [{ id: 'd1', name: 'Phone', status: 'active' }],
						computers: [{ id: 'c1', name: 'Studio Mac', status: 'online' }],
						quota: { granted: 100, transient: 0, actorId: 'sam-example', snapshot: null, controlled: true, outgoingDrafts: [], live: true },
						projects: [{ id: 'p1', name: 'Example Project' }]
					}
				}
			}
		]
	});
	expect(shapeIssues.some((i) => i.includes('ReadQuota') && i.includes('/api/hub-home'))).toBe(true);
	expect(shapeIssues.some((i) => i.includes('ReadSession'))).toBe(true);
	expect(shapeIssues.some((i) => i.includes('ReadDevices'))).toBe(true);
	expect(shapeIssues.some((i) => i.includes('ReadComputers'))).toBe(true);
	expect(shapeIssues.some((i) => i.includes('ListProjects') && i.includes('local only'))).toBe(true);
	// Explorer ReadParts* resolve to their real GET endpoints (not local only)
	const { resolveStepApiRequest } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringApi'
	);
	expect(
		resolveStepApiRequest(
			{ kind: 'field', label: 'Factories', component: 'src/pages/ProjectFactories.svelte', factory: 'ReadPartsList', step: 'read-parts-list' },
			{ factories: [], endpoints: [] }
		)
	).toBe('GET /api/projects/:projectId/parts/factories');
	expect(
		resolveStepApiRequest(
			{ kind: 'field', label: 'Overview', component: 'src/pages/ProjectParts.svelte', factory: 'ReadPartsOverview', step: 'read-parts-overview' },
			{ factories: [], endpoints: [] }
		)
	).toBe('GET /api/projects/:projectId/parts/overview');
	// Main Hub catalogue now includes ReadSession, ReadDevices, ReadComputers with typed non-secret results
	const authEp = cat.catalogue.endpoints.find((e) => e.method === 'GET' && e.path === '/api/auth/status');
	expect(authEp?.response.name).toBe('AuthStatus');
	expect(JSON.stringify(authEp?.response)).toContain('"name"');
	expect(JSON.stringify(authEp?.response)).not.toMatch(/token|sessionId/i);
	const devEp = cat.catalogue.endpoints.find((e) => e.method === 'GET' && e.path === '/api/account/devices');
	expect(devEp?.response.name).toBe('AccountDeviceInventory');
	const compEp = cat.catalogue.endpoints.find((e) => e.method === 'GET' && e.path === '/api/remote/hosts');
	expect(compEp?.response.name).toBe('ReadComputersResult');
	// Zero-body POST /api/auth/logout passes typedBindingIssue
	expect(
		typedBindingIssue(cat.catalogue, {
			kind: 'action',
			component: page,
			prop: 'onSignOut',
			port: 'request',
			factory: 'SignOut',
			step: 'sign-out',
			apiRequest: 'POST /api/auth/logout'
		})
	).toBeNull();
});
