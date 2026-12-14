import { createHash } from 'node:crypto';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { pinnedApiPrompt } from '../src/commands/development-tooling/factory-command/factoryRunUiApiPrompt';
import { withTempRepo } from './support/temporary';

function write(root: string, rel: string, content: string) {
	mkdirSync(dirname(join(root, rel)), { recursive: true });
	writeFileSync(join(root, rel), content);
}

const sveltePath = 'packages/example/src/shared/Frame.svelte';
const planPath = 'designs/example/plan.json';
const rowsTypes =
	'export interface FrameRow {\n\ttitle: string;\n\tdueLabel?: string;\n\tonDone?(event: MouseEvent): void;\n}';
const frameTypes =
	"import type { Snippet } from 'svelte';\nimport type { FrameRow } from './rows.types';\nexport type { FrameRow };\nexport type Mode = 'list' | 'grid';\nexport interface FrameProps {\n\theading: string;\n\trows: FrameRow[];\n\tmode: Mode;\n\tcount?: string | number;\n\tonOpen?: () => void;\n\tchildren?: Snippet;\n\tfooter: Snippet;\n}";
const frameSource =
	'<script lang="ts">\nimport type { FrameProps } from \'./Frame.types\';\nlet { heading, rows, mode, count, onOpen, children, footer }: FrameProps = $props();\n</script>';

function seedFrameFiles(root: string) {
	write(root, sveltePath, frameSource);
	write(root, 'packages/example/src/shared/Frame.types.ts', frameTypes);
	write(root, 'packages/example/src/shared/rows.types.ts', rowsTypes);
}

function seedPinnedPlanRepo(root: string, git: (...args: string[]) => string) {
	seedFrameFiles(root);
	write(
		root,
		'src/routes/api/tasks/+server.ts',
		'export function GET() { return new Response(); }\nexport const POST = () => new Response();'
	);
	write(
		root,
		'packages/hub/src/routes/api/items/[id]/+server.ts',
		'export async function DELETE() { return new Response(); }'
	);
	const planObj = {
		schemaVersion: 1,
		name: 'Example',
		uiWiring: {
			bindings: [
				{ component: sveltePath, apiRequest: 'PATCH /api/frame/state' },
				{ component: 'packages/example/src/Other.svelte', apiRequest: 'PUT /api/ignored' }
			]
		}
	};
	const planText = JSON.stringify(planObj, null, 2);
	write(root, planPath, planText);
	git('add', '.');
	git('commit', '-qm', 'pinned plan');
	return {
		planObj,
		planCommit: git('rev-parse', 'HEAD'),
		planSha256: createHash('sha256').update(planText).digest('hex')
	};
}

function dirtyRepoAfterPin(root: string, git: (...args: string[]) => string) {
	write(
		root,
		'packages/example/src/shared/rows.types.ts',
		rowsTypes.replace('dueLabel?:', 'staleField:')
	);
	write(
		root,
		'src/routes/api/stale/+server.ts',
		'export function POST() { return new Response(); }'
	);
	git('add', '.');
	git('commit', '-qm', 'newer head');
	write(
		root,
		sveltePath,
		'<script lang="ts">let { workingTreeOnly }: { workingTreeOnly: string } = $props();</script>'
	);
	write(root, 'app/api/worktree/route.ts', 'export function GET() { return new Response(); }');
}

function assertPinnedPrompt(prompt: string, planCommit: string) {
	expect(prompt).toContain(
		`Target ${sveltePath} (part: card, component: Frame, commit: ${planCommit})`
	);
	expect(prompt).toContain('- heading: string (required)');
	expect(prompt).toContain(
		'- rows: { title: string; dueLabel?: string; onDone?: (MouseEvent) => void }[] (required)'
	);
	expect(prompt).toContain('- mode: "grid" | "list" (required)');
	expect(prompt).toContain('- count: number | string (optional)');
	expect(prompt).toContain('- onOpen: () => void (optional)');
	expect(prompt).toContain('- children: Snippet (optional)');
	expect(prompt).toContain('- footer: Snippet (required)');
	expect(prompt).toContain('Required props: heading, rows, mode, footer');
	expect(prompt).toContain('Planned slots: children (optional Snippet), footer (required Snippet)');
	expect(prompt).toContain('| PATCH | /api/frame/state |');
	expect(prompt).toContain('| DELETE | /api/items/[id] |');
	expect(prompt).toContain('| GET | /api/tasks |');
	expect(prompt).toContain('| POST | /api/tasks |');
	for (const stale of [
		'staleField',
		'workingTreeOnly',
		'/api/stale',
		'/api/worktree',
		'/api/ignored'
	]) {
		expect(prompt).not.toContain(stale);
	}
}

function targetRow(part: string, path: string, componentName: string, planSha256: string) {
	return {
		part,
		path,
		target: path,
		componentName,
		planSha256,
		content: part,
		sharedDependencies: []
	};
}

test('pinnedApiPrompt emits sibling prop types, required props, planned slots and method/path table from pinned plan commit only', () =>
	withTempRepo((repo) => {
		const { planObj, planCommit, planSha256 } = seedPinnedPlanRepo(repo.root, repo.git);
		dirtyRepoAfterPin(repo.root, repo.git);
		const prompt = pinnedApiPrompt(repo.root, {
			planCommit,
			planPath,
			planSha256,
			approvedPlan: planObj,
			'prepared-targets': [targetRow('card', sveltePath, 'Frame', planSha256)]
		});
		assertPinnedPrompt(prompt, planCommit);
	}));

test('includes Hub page-slot and handles new target files not yet in pinned commit', () =>
	withTempRepo((repo) => {
		const pagePath = 'packages/hub/src/built/pages/HubTasksPage.svelte';
		const newPath = 'packages/hub/src/built/components/NewBadge.svelte';
		const planObj = { schemaVersion: 1, name: 'Tasks' };
		const planText = JSON.stringify(planObj);
		write(
			repo.root,
			pagePath,
			'<script lang="ts">let { title }: { title: string } = $props();</script>'
		);
		write(repo.root, planPath, planText);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'hub tasks');
		const planCommit = repo.git('rev-parse', 'HEAD');
		const planSha256 = createHash('sha256').update(planText).digest('hex');
		const prompt = pinnedApiPrompt(repo.root, {
			planCommit,
			planPath,
			'prepared-targets': [
				targetRow('tasks-page', pagePath, 'HubTasksPage', planSha256),
				targetRow('badge', newPath, 'NewBadge', planSha256)
			]
		});
		expect(prompt).toContain('Planned slots: page-slot ([data-page-slot] in HubPagesShell)');
		expect(prompt).toContain(`Target ${newPath}`);
		expect(prompt).toContain('Props: new file (not in pinned commit)');
		expect(prompt).toContain('Required props: none');
		expect(prompt).toContain('Method and path table: none');
	}));

test('rejects invalid commits, unsafe paths, symlinks and plan digest mismatches', () =>
	withTempRepo((repo) => {
		seedFrameFiles(repo.root);
		mkdirSync(join(repo.root, 'src'));
		symlinkSync('../' + sveltePath, join(repo.root, 'src/Alias.svelte'));
		const planText = JSON.stringify({ schemaVersion: 1, name: 'Example' });
		write(repo.root, planPath, planText);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'base');
		const planCommit = repo.git('rev-parse', 'HEAD');
		const planSha256 = createHash('sha256').update(planText).digest('hex');
		const baseRow = targetRow('card', sveltePath, 'Frame', planSha256);
		for (const badCommit of ['HEAD', planCommit.slice(0, 12), '0'.repeat(40), undefined]) {
			expect(() =>
				pinnedApiPrompt(repo.root, { planCommit: badCommit, 'prepared-targets': [baseRow] })
			).toThrow();
		}
		for (const badPath of [
			'../Frame.svelte',
			'src/../Frame.svelte',
			'src/Alias.svelte',
			'private/Frame.svelte'
		]) {
			expect(() =>
				pinnedApiPrompt(repo.root, {
					planCommit,
					'prepared-targets': [{ ...baseRow, path: badPath, target: badPath }]
				})
			).toThrow();
		}
		expect(() =>
			pinnedApiPrompt(repo.root, {
				planCommit,
				planPath: '../plan.json',
				'prepared-targets': [baseRow]
			})
		).toThrow();
		expect(() =>
			pinnedApiPrompt(repo.root, {
				planCommit,
				planPath,
				'prepared-targets': [{ ...baseRow, planSha256: 'f'.repeat(64) }]
			})
		).toThrow();
	}));

test('pinnedApiPrompt takes replaced page API from plan, keeps strict check on reused catalog components with generic types, and omits unplanned props', () =>
	withTempRepo((repo) => {
		const pagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
		const headingPath = 'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
		const cardPath = 'packages/reports/src/components/projects-sessions/hub-home/HubHomeChoices.svelte';
		// Old hand-adapted page with completely different props (and unsupported syntax)
		write(
			repo.root,
			pagePath,
			'<script lang="ts">let { morningSync, openChat2 }: { morningSync: string; openChat2: () => void } = $props();</script>'
		);
		// Reused catalog component with extra optional prop `groups` not in plan
		write(
			repo.root,
			headingPath,
			'<script lang="ts">let { title, groups }: { title: string; groups?: string[] } = $props();</script>'
		);
		// Reused catalog component using Pick<...> and Record<...>
		write(
			repo.root,
			cardPath,
			`<script lang="ts">type HomeAgent = { options: string[]; meta: Record<string, string> }; let { agent, onpick }: { agent: Pick<HomeAgent, 'options' | 'meta'>; onpick: (n: number) => void } = $props();</script>`
		);
		const planObj = {
			schemaVersion: 1,
			name: 'HubScheduledPage',
			uiWiring: {
				bindings: [
					{ component: pagePath, kind: 'field', prop: 'scheduled', apiRequest: 'GET /api/scheduled' },
					{ component: pagePath, kind: 'action', prop: 'all', apiRequest: 'GET /api/scheduled' },
					{ component: headingPath, kind: 'field', prop: 'title', apiRequest: 'local only' },
					{ component: cardPath, kind: 'field', prop: 'agent', apiRequest: 'local only' }
				]
			}
		};
		const planText = JSON.stringify(planObj, null, 2);
		write(repo.root, planPath, planText);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'scheduled pin');
		const planCommit = repo.git('rev-parse', 'HEAD');
		const planSha256 = createHash('sha256').update(planText).digest('hex');
		const prompt = pinnedApiPrompt(repo.root, {
			planCommit,
			planPath,
			planSha256,
			approvedPlan: planObj,
			'prepared-targets': [
				targetRow('HubScheduledPage', pagePath, 'HubScheduledPage', planSha256),
				targetRow('SectionHeading', headingPath, 'SectionHeading', planSha256),
				targetRow('HubHomeChoices', cardPath, 'HubHomeChoices', planSha256)
			]
		});
		expect(prompt).toContain('- scheduled:');
		expect(prompt).toContain('- all:');
		expect(prompt).not.toContain('morningSync');
		expect(prompt).not.toContain('openChat2');
		expect(prompt).toContain('- groups:');
		expect(prompt).toContain('Pick<');
		expect(prompt).toContain('Record<string, string>');
		// Strict check remains on reused catalog components: broken catalog component still throws
		write(repo.root, cardPath, '<script lang="ts">let broken = $props();</script>');
		repo.git('add', '.');
		repo.git('commit', '-qm', 'broken catalog');
		const badCommit = repo.git('rev-parse', 'HEAD');
		expect(() =>
			pinnedApiPrompt(repo.root, {
				planCommit: badCommit,
				planPath,
				planSha256,
				approvedPlan: planObj,
				'prepared-targets': [
					targetRow('HubScheduledPage', pagePath, 'HubScheduledPage', planSha256),
					targetRow('HubHomeChoices', cardPath, 'HubHomeChoices', planSha256)
				]
			})
		).toThrow('Cannot verify the declared target API against the pinned plan.');
	}));

test('Tasks regression: assertUiTargetApis accepts replaced page with planned API while strictly rejecting changed catalog component APIs', async () => {
	const { assertUiTargetApis, uiTargetApiIssues } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiTargetApis'
	);
	await withTempRepo((repo) => {
		const pagePath = 'packages/reports/src/built/pages/HubTasksPage.svelte';
		const headingPath = 'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
		const headingTypes = 'packages/reports/src/built/components/shared-primitives/SectionHeading.types.ts';
		const boardPath = 'packages/reports/src/components/projects-sessions/hub-home/HubHomeBoardCards.svelte';
		// Old hand-adapted page at planCommit
		write(
			repo.root,
			pagePath,
			'<script lang="ts">let { taskId, taskId2 }: { taskId?: string; taskId2?: string } = $props();</script>'
		);
		// Pinned catalog components at planCommit
		write(repo.root, headingTypes, 'export interface SectionHeadingProps { title: string; groups: string[]; }\n');
		write(
			repo.root,
			headingPath,
			`<script lang="ts">import type { SectionHeadingProps } from './SectionHeading.types'; let { title, groups }: SectionHeadingProps = $props();</script>`
		);
		write(
			repo.root,
			boardPath,
			`<script lang="ts">let { cards, label, now, show }: { cards: { id: string; title: string }[]; label: string; now: number; show: (key: string) => void } = $props();</script>`
		);
		const planText = JSON.stringify({ schemaVersion: 1, name: 'HubTasksPage' });
		write(repo.root, planPath, planText);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'tasks pin');
		const commit = repo.git('rev-parse', 'HEAD');
		const sha = createHash('sha256').update(planText).digest('hex');
		const prepared = [
			{
				...targetRow('HubTasksPage', pagePath, 'HubTasksPage', sha),
				content: 'HubTasksPage\ntasks -> ReadTasks.read-tasks\nStates: loading, empty, populated',
				sharedDependencies: ['HubHomeBoardCards', 'SectionHeading']
			},
			targetRow('HubHomeBoardCards', boardPath, 'HubHomeBoardCards', sha),
			targetRow('SectionHeading', headingPath, 'SectionHeading', sha)
		];
		const goodPage = `<script lang="ts">import type { HubTasksPageProps } from './HubTasksPage.types'; let { tasks }: HubTasksPageProps = $props();</script><main></main>`;
		const goodHeading = `<script lang="ts">import type { SectionHeadingProps } from './SectionHeading.types'; let { title = '', groups = [] }: SectionHeadingProps = $props();</script><h1>{title}</h1>`;
		const goodBoard = `<script lang="ts">let { cards = [], label = '', now = 0, show = () => {} }: { cards: { id: string; title: string }[]; label: string; now: number; show: (key: string) => void } = $props();</script><ul></ul>`;
		const goodBundle = JSON.stringify({
			files: [
				{ path: pagePath, content: goodPage },
				{ path: boardPath, content: goodBoard },
				{ path: headingPath, content: goodHeading }
			]
		});
		// Good: replaced page takes new `tasks` API; reused catalog components preserve their pinned APIs
		expect(() => assertUiTargetApis(repo.root, commit, prepared, goodBundle)).not.toThrow();
		expect(uiTargetApiIssues(repo.root, commit, prepared, goodBundle)).toEqual([]);

		// Bad 1: SectionHeading drops required `groups` prop -> MUST be rejected by both code-part and remote proof
		const badHeading = `<script lang="ts">import type { SectionHeadingProps } from './SectionHeading.types'; let { title = '' }: SectionHeadingProps = $props();</script><h1>{title}</h1>`;
		const badHeadingBundle = JSON.stringify({
			files: [
				{ path: pagePath, content: goodPage },
				{ path: boardPath, content: goodBoard },
				{ path: headingPath, content: badHeading }
			]
		});
		expect(() => assertUiTargetApis(repo.root, commit, prepared, badHeadingBundle)).toThrow(
			/Generated target does not preserve its pinned component API.*SectionHeading\.svelte/
		);
		expect(uiTargetApiIssues(repo.root, commit, prepared, badHeadingBundle)[0]).toContain(headingPath);

		// Bad 2: HubHomeBoardCards changes `now: number` to `now: string` -> MUST be rejected by both
		const badBoard = goodBoard.replace('now: number', 'now: string').replace('now = 0', "now = ''");
		const badBoardBundle = JSON.stringify({
			files: [
				{ path: pagePath, content: goodPage },
				{ path: boardPath, content: badBoard },
				{ path: headingPath, content: goodHeading }
			]
		});
		expect(() => assertUiTargetApis(repo.root, commit, prepared, badBoardBundle)).toThrow(
			/Generated target does not preserve its pinned component API.*HubHomeBoardCards\.svelte/
		);
		expect(uiTargetApiIssues(repo.root, commit, prepared, badBoardBundle)[0]).toContain(boardPath);
	});
});

test('pinned catalog components allow data-field for pinned props, $reports type-only imports, and surface pinned declaration in prompts and API errors', async () => {
	const { verifyUi } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringSource'
	);
	const { uiTargetApiIssues } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiTargetApis'
	);
	const cardPath = 'packages/reports/src/built/components/shared-primitives/CardFrame.svelte';
	const plansPath = 'packages/reports/src/components/projects-sessions/hub-home/HubHomePlans.svelte';
	const plan = {
		version: 1 as const,
		target: 'Vault',
		kind: 'page' as const,
		needs: 'Vault',
		inventory: [],
		bindings: [
			{
				kind: 'field' as const,
				label: 'Heading',
				selector: '.card-heading',
				component: cardPath,
				prop: 'heading',
				factory: 'ui-local',
				step: 'heading',
				port: 'heading',
				module: 'ui-local',
				moduleSha256: null,
				definitionSha256: null,
				apiRequest: 'local only'
			}
		],
		states: [{ name: 'populated', when: 'loaded', shows: 'content' }],
		components: [],
		issues: []
	};
	const cardSource = `<script lang="ts">let { heading = '', count = '', rows = [] }: { heading: string; count: string; rows: { title: string }[] } = $props();</script><section class="card-heading"><h2 data-field="heading">{heading}</h2><span data-field="count">{count}</span><ul data-field="rows">{#each rows as r}<li>{r.title}</li>{/each}</ul></section>`;
	const pinnedMap = new Map([[cardPath, new Set(['heading', 'count', 'rows'])]]);
	expect(verifyUi(plan, JSON.stringify({ files: [{ path: cardPath, content: cardSource }] }), undefined, pinnedMap)).toEqual([]);

	const plansPlan = {
		...plan,
		target: 'Plans',
		bindings: [
			{
				kind: 'field' as const,
				label: 'Plans',
				selector: '.plans',
				component: plansPath,
				prop: 'plans',
				factory: 'ui-local',
				step: 'plans',
				port: 'plans',
				module: 'ui-local',
				moduleSha256: null,
				definitionSha256: null,
				apiRequest: 'local only'
			}
		],
		components: []
	};
	const plansSource = `<script lang="ts">import type { HomePlan, HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types'; let { plans = null, agents = [] }: { plans: HomePlan[] | null; agents: HomeAgent[] } = $props();</script><ul class="plans" data-field="plans">{#each plans ?? [] as row}<li>{row.title}</li>{/each}</ul>`;
	const plansPinned = new Map([[plansPath, new Set(['plans', 'agents'])]]);
	expect(
		verifyUi(plansPlan, JSON.stringify({ files: [{ path: plansPath, content: plansSource }] }), undefined, plansPinned)
	).toEqual([]);

	await withTempRepo((repo) => {
		const viewTypes = 'packages/reports/src/components/projects-sessions/hub-home/hubHomeView.types.ts';
		const projCard = 'packages/reports/src/components/projects-sessions/hub-home/HubHomeProjectCard.svelte';
		write(repo.root, viewTypes, 'export interface HomeView { owner: boolean; now: number; }\n');
		write(
			repo.root,
			projCard,
			`<script lang="ts">import type { HomeView } from './hubHomeView.types';\nlet { view, open }: { view: HomeView; open: () => void } = $props();</script><section></section>`
		);
		const planObj = { schemaVersion: 1, name: 'HubProjectsPage', uiWiring: { bindings: [] } };
		const planText = JSON.stringify(planObj);
		write(repo.root, planPath, planText);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'projects pin');
		const commit = repo.git('rev-parse', 'HEAD');
		const sha = createHash('sha256').update(planText).digest('hex');
		const prepared = [targetRow('HubHomeProjectCard', projCard, 'HubHomeProjectCard', sha)];
		const prompt = pinnedApiPrompt(repo.root, {
			planCommit: commit,
			planPath,
			planSha256: sha,
			approvedPlan: planObj,
			'prepared-targets': prepared
		});
		expect(prompt).toContain("import type { HomeView } from './hubHomeView.types'");
		const issues = uiTargetApiIssues(
			repo.root,
			commit,
			prepared,
			JSON.stringify({ files: [{ path: projCard, content: '<script lang="ts">let { project }: { project: string } = $props();</script>' }] })
		);
		expect(issues[0]).toContain("import type { HomeView } from './hubHomeView.types'");

		// Page build with reused read-only catalog component:
		// 1. pinnedApiPrompt exposes the reused component's exact props as read-only context
		const reusedPrompt = pinnedApiPrompt(repo.root, {
			planCommit: commit,
			planPath,
			planSha256: sha,
			approvedPlan: planObj,
			'prepared-targets': [
				targetRow('HubProjectsPage', 'packages/reports/src/built/pages/HubProjectsPage.svelte', 'HubProjectsPage', sha)
			],
			reusedComponents: [{ part: 'HubHomeProjectCard', path: projCard, componentName: 'HubHomeProjectCard', commit }]
		});
		expect(reusedPrompt).toContain('Reused read-only catalog component');
		expect(reusedPrompt).toContain("import type { HomeView } from './hubHomeView.types'");

		// 2. verifyUi accepts page-only bundle omitting reusedPaths, and rejects rewriting a reused path
		const pagePath = 'packages/reports/src/built/pages/HubVaultPage.svelte';
		const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
		const vaultCardPath = 'packages/reports/src/built/components/VaultRequestCard.svelte';
		const reusedSet = new Set([headingPath, vaultCardPath]);
		const vaultPlan = {
			...plan,
			target: 'HubVaultPage',
			bindings: [
				{
					...plan.bindings[0],
					component: headingPath
				},
				{
					kind: 'field' as const,
					label: 'Items',
					selector: '.items',
					component: pagePath,
					prop: 'items',
					factory: 'ui-local',
					step: 'items',
					port: 'items',
					module: 'ui-local',
					moduleSha256: null,
					definitionSha256: null,
					apiRequest: 'local only'
				}
			]
		};
		const pageOnly = `<script lang="ts">import type { HubVaultPageProps } from './HubVaultPage.types'; import PageHeading from '../components/PageHeading.svelte'; import VaultRequestCard from '../components/VaultRequestCard.svelte'; let { items }: HubVaultPageProps = $props();</script><PageHeading title="Vault" /><VaultRequestCard /><div class="items" data-field="items">{items}</div>`;
		expect(
			verifyUi(vaultPlan, JSON.stringify({ files: [{ path: pagePath, content: pageOnly }] }), undefined, undefined, reusedSet)
		).toEqual([]);
		const rewritten = verifyUi(
			vaultPlan,
			JSON.stringify({ files: [{ path: pagePath, content: pageOnly }, { path: headingPath, content: cardSource }] }),
			undefined,
			undefined,
			reusedSet
		);
		expect(rewritten.some((m) => m.includes('Reused catalog component is read-only'))).toBe(true);
	});
});

test('composed page allows safe static defaults in $props and rejects unguarded .length on un-defaulted props', async () => {
	const { verifyUi } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringSource'
	);
	const { buildInstructions } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringRunPrompts'
	);
	const pagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
	const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
	const cardPath = 'packages/reports/src/built/components/ScheduledCard.svelte';
	const plan = {
		version: 1 as const,
		target: 'HubScheduledPage',
		kind: 'page' as const,
		needs: 'Scheduled',
		inventory: [],
		bindings: [
			{
				kind: 'field' as const,
				label: 'Scheduled',
				selector: '.ny-grid',
				component: pagePath,
				prop: 'scheduled',
				factory: 'ReadScheduled',
				step: 'read-scheduled',
				port: 'scheduled',
				module: 'ReadScheduled',
				moduleSha256: null,
				definitionSha256: null,
				apiRequest: 'GET /api/scheduled'
			}
		],
		states: [
			{
				name: 'populated',
				when: 'loaded',
				shows: 'rows',
				fixtureProps: { [pagePath]: { scheduled: [{ id: '1', title: 'Run' }] } }
			}
		],
		components: [],
		issues: []
	};
	const calendarPath = 'packages/reports/src/built/components/ScheduledCalendar.svelte';
	const reused = new Set([headingPath, cardPath, calendarPath]);
	const unguarded = `<script lang="ts">import type { HubScheduledPageProps } from './HubScheduledPage.types'; import PageHeading from '../components/PageHeading.svelte'; import ScheduledCard from '../components/ScheduledCard.svelte'; import ScheduledCalendar from '../components/ScheduledCalendar.svelte'; let { scheduled }: HubScheduledPageProps = $props();</script><PageHeading title="Scheduled" /><ScheduledCard /><ScheduledCalendar /><span>{scheduled.length}</span><ul class="ny-grid" data-field="scheduled">{#each scheduled as row (row.id)}<li>{row.title}</li>{/each}</ul>`;
	const badIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: unguarded }] }), undefined, undefined, reused);
	expect(badIssues.some((m) => m.includes('scheduled') && m.includes('default'))).toBe(true);

	const defaulted = unguarded.replace('let { scheduled }', 'let { scheduled = [] }');
	expect(verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: defaulted }] }), undefined, undefined, reused)).toEqual([]);

	const prompt = buildInstructions(plan, false, undefined, reused);
	expect(prompt).toContain('= []');
});

test('PageHeading single ui-local component is not treated as draft and always prompts for JSON {files:[{path,content}]}', async () => {
	const { buildInstructions } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringRunPrompts'
	);
	const { isDraftPlan } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringRun'
	);
	const path = 'packages/reports/src/built/components/PageHeading.svelte';
	const plan = {
		version: 1 as const,
		target: 'PageHeading',
		kind: 'component' as const,
		needs: 'PageHeading',
		inventory: [],
		bindings: [
			{
				kind: 'field' as const,
				label: 'title',
				selector: 'h1#ny-title',
				component: path,
				prop: 'title',
				factory: 'ui-local',
				step: 'title',
				port: 'title',
				module: 'output/built-factories/ui-local/steps/title/title.ts',
				moduleSha256: null,
				definitionSha256: null,
				apiRequest: 'local only'
			}
		],
		states: [{ name: 'populated', when: 'loaded', shows: 'heading' }],
		components: [],
		issues: []
	};
	expect(isDraftPlan({ planPath: 'plan.json', approvedPlan: { name: 'PageHeading' } }, plan)).toBe(false);
	expect(buildInstructions(plan, false)).toContain('Return ui-part-code as JSON text {files:[{path,content}]}.');
	expect(buildInstructions(plan, true)).toContain('Return ui-part-code as JSON text {files:[{path,content}]}.');

	const { designPromptSection } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringDesign'
	);
	const { verifyUi } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringSource'
	);
	const design = [{ viewport: 'desktop' as const, html: '<header class="ny-head"><h1>Title</h1></header>', css: '.ny-head{display:flex}' }];
	expect(designPromptSection(design, 'PageHeading')).not.toContain('keep artboard html/body background, font and full-viewport height');
	expect(designPromptSection(design, 'HubPagesShell')).toContain('min-height:100vh;height:100dvh');
	const tallHeading = `<script lang="ts">import type { PageHeadingProps } from './PageHeading.types'; let { title = '' }: PageHeadingProps = $props();</script><header class="ny-head" data-part="PageHeading"><h1 id="ny-title" data-field="title">{title}</h1></header><style>.ny-head{min-height:100vh;height:100dvh}</style>`;
	const tallIssues = verifyUi(
		{ ...plan, design },
		JSON.stringify({ files: [{ path, content: tallHeading }] })
	);
	expect(tallIssues.some((m) => /100vh|100dvh|viewport height/i.test(m))).toBe(true);
});

test('NeedsYouAnswer: allows forwarding reused catalog props (agent, onpick, onother) and rewrites $reports aliases in reused modules', async () => {
	const { verifyUi } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringSource'
	);
	const { addReusedPlanModules } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiReusedModules'
	);
	const pagePath = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
	const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
	const choicesPath = 'packages/reports/src/built/components/AskAnswerForm.svelte';
	const plan = {
		version: 1 as const,
		target: 'HubNeedsYouAnswerPage',
		kind: 'page' as const,
		needs: 'NeedsYouAnswer',
		inventory: [],
		bindings: [
			{
				kind: 'field' as const,
				label: 'Question',
				selector: '.ny-summary',
				component: pagePath,
				prop: 'question',
				factory: 'ReadOpenAsks',
				step: 'read-open-asks',
				port: 'question',
				module: 'ReadOpenAsks',
				moduleSha256: null,
				definitionSha256: null,
				apiRequest: 'GET /api/open-asks'
			}
		],
		states: [{ name: 'populated', when: 'loaded', shows: 'question' }],
		components: [],
		issues: []
	};
	const reusedSet = new Set([headingPath, choicesPath]);
	const pinnedMap = new Map([[choicesPath, new Set(['agent', 'onpick', 'onother'])]]);
	const goodPage = `<script lang="ts">import type { HubNeedsYouAnswerPageProps } from './HubNeedsYouAnswerPage.types'; import PageHeading from '../components/PageHeading.svelte'; import AskAnswerForm from '../components/AskAnswerForm.svelte'; let { question = '', agent, onpick = () => {}, onother = () => {} }: HubNeedsYouAnswerPageProps = $props();</script><PageHeading title="Needs you" /><p class="ny-summary" data-field="question">{question}</p><AskAnswerForm {agent} {onpick} {onother} />`;
	expect(
		verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: goodPage }] }), undefined, pinnedMap, reusedSet)
	).toEqual([]);

	const badPage = goodPage.replace('onother = () => {}', 'onother = () => {}, bogus = ""');
	expect(
		verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: badPage }] }), undefined, pinnedMap, reusedSet)
	).toContain(`${pagePath} — Unmapped prop bogus`);

	await withTempRepo((repo) => {
		write(
			repo.root,
			'packages/reports/src/components/shared-primitives/LinkifiedText.svelte',
			'<script lang="ts">let { text = "" } = $props();</script><span>{text}</span>'
		);
		write(
			repo.root,
			choicesPath,
			`<script lang="ts">import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte'; let { agent } = $props();</script><LinkifiedText text="ok" />`
		);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'choices with $reports import');
		const commit = repo.git('rev-parse', 'HEAD');
		const modules = new Map<string, string>([
			['/' + pagePath, `import AskAnswerForm from '../components/AskAnswerForm.svelte'; export default {};`]
		]);
		addReusedPlanModules(repo.root, commit, modules);
		const choicesCompiled = modules.get('/' + choicesPath) ?? '';
		expect(choicesCompiled).not.toContain('$reports/');
		expect(choicesCompiled).toContain('/packages/reports/src/components/shared-primitives/LinkifiedText.svelte');
		expect(modules.has('/packages/reports/src/components/shared-primitives/LinkifiedText.svelte')).toBe(true);
	});
});

test('readReusedTargetApis and pinnedApiPrompt handle landed reused component without sibling .types.ts and include target+reason on strict failures', async () => {
	const { readUiTargetApis, readReusedTargetApis } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiTargetApis'
	);
	await withTempRepo((repo) => {
		const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
		const pagePath = 'packages/reports/src/built/pages/HubTasksPage.svelte';
		write(
			repo.root,
			headingPath,
			`<script lang="ts">import type { PageHeadingProps } from './PageHeading.types';\nlet { countLabel, subtitle, title }: PageHeadingProps = $props();</script><header><h1>{title}</h1></header>`
		);
		const planObj = { schemaVersion: 1, name: 'HubTasksPage', uiWiring: { bindings: [] } };
		const planText = JSON.stringify(planObj);
		write(repo.root, planPath, planText);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'landed pageheading without types file');
		const commit = repo.git('rev-parse', 'HEAD');
		const sha = createHash('sha256').update(planText).digest('hex');

		// Reused PageHeading without sibling .types.ts succeeds via readReusedTargetApis & pinnedApiPrompt
		const reusedRow = targetRow('PageHeading', headingPath, 'PageHeading', sha);
		const reusedApis = readReusedTargetApis(repo.root, commit, [reusedRow]);
		expect(reusedApis[0].props.map((p) => p.name)).toEqual(['countLabel', 'subtitle', 'title']);

		const prompt = pinnedApiPrompt(repo.root, {
			planCommit: commit,
			planPath,
			planSha256: sha,
			approvedPlan: planObj,
			'prepared-targets': [targetRow('HubTasksPage', pagePath, 'HubTasksPage', sha)],
			reusedComponents: [{ part: 'PageHeading', path: headingPath, componentName: 'PageHeading', commit }]
		});
		expect(prompt).toContain('Reused read-only catalog component');
		expect(prompt).toContain('- title:');
		expect(prompt).toContain('- countLabel:');

		// Strict readUiTargetApis on a writable target without sibling .types.ts STILL throws and names target + reason
		expect(() => readUiTargetApis(repo.root, commit, [reusedRow])).toThrow(
			new RegExp(`Cannot verify the declared target API against the pinned plan.*${headingPath.replace(/\./g, '\\.')}`)
		);
	});
});

test('uiRuntime bundles svelte-i18n into the browser importmap so reused components like HubHomeChoices mount', async () => {
	const { UI_RUNTIME_PACKAGES } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiRuntime'
	);
	expect(UI_RUNTIME_PACKAGES).toContain('svelte-i18n');
	expect(UI_RUNTIME_PACKAGES).toContain('svelte/store');
});

test('addReusedPlanModules bundles static and lazy JSON imports as local ES modules without relaxing CSP', async () => {
	const { addReusedPlanModules } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiReusedModules'
	);
	await withTempRepo((repo) => {
		const localePath = 'packages/reports/src/utils/reports-media/reportLocale.ts';
		const enPath = 'packages/reports/src/utils/reports-media/report-locale/en.json';
		const frPath = 'packages/reports/src/utils/reports-media/report-locale/fr.json';
		const choicesPath = 'packages/reports/src/components/projects-sessions/hub-home/HubHomeChoices.svelte';
		write(repo.root, enPath, JSON.stringify({ ask: { submit: 'Send answer' } }));
		write(repo.root, frPath, JSON.stringify({ ask: { submit: 'Envoyer' } }));
		write(
			repo.root,
			localePath,
			`import english from './report-locale/en.json' with { type: 'json' };\nexport const loadFr = () => import('./report-locale/fr.json', { with: { type: 'json' } });\nexport const en = english;\n`
		);
		write(
			repo.root,
			choicesPath,
			`<script lang="ts">import { en } from '$reports/utils/reports-media/reportLocale';</script><div>{en.ask.submit}</div>`
		);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'add locale json');
		const commit = repo.git('rev-parse', 'HEAD');

		const modules = new Map<string, string>([
			[
				'/packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte',
				`import HubHomeChoices from '/packages/reports/src/components/projects-sessions/hub-home/HubHomeChoices.svelte'; export default HubHomeChoices;`
			]
		]);
		addReusedPlanModules(repo.root, commit, modules);

		const localeJs = modules.get('/packages/reports/src/utils/reports-media/reportLocale') ?? '';
		expect(localeJs).not.toMatch(/\bwith\s*\{\s*type\s*:\s*['"]json['"]\s*\}/);
		expect(modules.get('/' + enPath)).toContain('export default');
		expect(modules.get('/' + enPath)).toContain('Send answer');
		expect(modules.get('/' + frPath)).toContain('export default');
		expect(modules.get('/' + frPath)).toContain('Envoyer');
	});
});
