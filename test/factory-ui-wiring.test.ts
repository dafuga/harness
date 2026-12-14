import { digest } from '../src/commands/development-tooling/factory-command/uiWiringRegistry';
import { test, expect, vi } from 'vitest';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { withTempRepo } from './support/temporary';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { wiringSheet } from '../src/commands/development-tooling/factory-command/uiWiringSheet';
import {
	bindUi,
	bindingModule,
	buildableUiPlan
} from '../src/commands/development-tooling/factory-command/uiWiringBinding';
import { readWiring } from '../src/commands/development-tooling/factory-command/uiWiringProof';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRun';

const path = 'src/Cart.svelte';
const step = 'open-cart';
const factory = 'CartFactory';
const modulePath = 'output/built-factories/CartFactory/steps/open-cart/open-cart.ts';
const inventory = [
	{ tag: 'button', selector: '#open' },
	{ tag: 'span', selector: '#total', field: 'total' }
];
const bindings = [
	{
		kind: 'action',
		label: 'Open cart',
		selector: '#open',
		prop: 'openCart',
		component: path,
		factory,
		step,
		port: 'open'
	},
	{
		kind: 'field',
		label: 'Cart total',
		selector: '#total',
		prop: 'total',
		component: path,
		factory,
		step,
		port: 'balance'
	}
];
const states = uiStates.map((name) => ({
	name,
	when: 'Cart is ' + name,
	shows: 'Show ' + name + ' <cart>'
}));
const source =
	'<script lang="ts">let {openCart,total}=$props();</script><button data-action="openCart" onclick={openCart}>Open</button><span data-field="total">{total}</span>';
const wave = (content: string) => JSON.stringify({ files: [{ path, content }] });
function write(root: string, file: string, text: string) {
	const dest = join(root, file);
	mkdirSync(dirname(dest), { recursive: true });
	writeFileSync(dest, text);
}
function ready(root: string) {
	write(
		root,
		'designs/factories/CartFactory/factory.json',
		JSON.stringify({ name: factory, steps: [{ id: step, inputs: ['open'], outputs: ['balance'] }] })
	);
	write(
		root,
		modulePath,
		'export async function executeOpenCart(input){return {balance:input.open}}'
	);
	return planUi(root, 'Cart', inventory, { bindings, states });
}
test('plan sheet, generated bindings and verification use real steps and published ports', () =>
	withTempRepo((repo) => {
		const plan = ready(repo.root);
		expect(plan.issues).toEqual([]);
		expect(plan.bindings[0].module).toBe(modulePath);
		const sheet = wiringSheet(plan);
		for (const word of [factory, step, 'balance', 'Open cart', ...uiStates])
			expect(sheet).toContain(word);
		expect(sheet).not.toContain('<cart>');
		expect(verifyUi(plan, wave(source))).toEqual([]);
		expect(verifyUi(plan, 'bad')).toContain(
			'Invalid UI file bundle. Expected JSON with Svelte files.'
		);
		const dispatch = vi.fn();
		const read = vi.fn(() => 42);
		const props = bindUi(plan, path, { dispatch, read });
		expect(props.total).toBe(42);
		(props.openCart as (arg: number) => unknown)(2);
		expect(dispatch).toHaveBeenCalledWith(
			expect.objectContaining({ factory, step, port: 'open' }),
			2
		);
		expect(read).toHaveBeenCalledWith(expect.objectContaining({ factory, step, port: 'balance' }));
	}));
test('unmapped DOM actions, missing states, mismatched ports and stale module evidence block verification', () =>
	withTempRepo((repo) => {
		ready(repo.root);
		const plan = planUi(repo.root, 'Cart', inventory, {
			bindings: [{ ...bindings[1], port: 'open' }],
			states: states.slice(1)
		});
		expect(plan.issues.join(' ')).toMatch(/#open/);
		expect(plan.issues.join(' ')).toMatch(/loading/);
		expect(plan.issues.join(' ')).toMatch(/balance|open/);
		expect(verifyUi(plan, wave(source)).length).toBeGreaterThan(0);
	}));
test('rejects omitted controls, wrong handlers, swapped fields and hand-written glue', () =>
	withTempRepo((repo) => {
		const plan = ready(repo.root);
		for (const bad of [
			source.replace('onclick={openCart}', 'onclick={total}'),
			source.replace('{total}</span>', '{openCart}</span>'),
			source.replace('{total}</span>', '42</span>'),
			source.replace(/<button.*button>/, ''),
			source + '<button>Other</button>',
			source + '<button data-action="openCart" onclick={openCart}>Unplanned</button>',
			source + '<div data-field="total">{total}</div>',
			source + '<input name="email">',
			source.replace('</script>', 'fetch("/api/cart")</script>'),
			source.replace('{openCart}>', '{()=>openCart()}>'),
			source.replace('total}=$props', 'total,extra}=$props')
		]) {
			expect(verifyUi(plan, wave(bad)), bad).not.toEqual([]);
		}
	}));
test('rechecks a committed plan and detects drift in a supplying module', () =>
	withTempRepo((repo) => {
		const plan = ready(repo.root);
		const wiringPath = 'output/build-plans/Cart/ui-wiring.json';
		write(repo.root, wiringPath, JSON.stringify(plan));
		repo.git('add', '-f', '.');
		repo.git('commit', '-qm', 'pin');
		const request = { name: 'Cart', planCommit: repo.git('rev-parse', 'HEAD'), wiringPath };
		expect(readWiring(repo.root, request)).toEqual(plan);
		write(repo.root, modulePath, readFileSync(join(repo.root, modulePath), 'utf8') + ' // changed');
		expect(() => readWiring(repo.root, request)).toThrow();
		expect(() => readWiring(repo.root, { ...request, name: 'Other' })).toThrow();
	}));

test('a declared missing factory permits a pinned page draft but never an assembly binding', () =>
	withTempRepo((repo) => {
		const plan = planUi(repo.root, 'Cart', inventory, { bindings, states });
		expect(plan.issues).toEqual([]);
		expect(plan.bindings).toHaveLength(2);
		expect(plan.bindings[0].moduleSha256).toBeNull();
		const visual = source
			.replace('onclick={openCart}', 'disabled')
			.replace('openCart,total', 'total=0');
		expect(verifyUi(plan, wave(visual), { shared: [] })).toEqual([]);
		for (const invalid of [
			visual + '<button>New</button>',
			visual.replace('total=0', 'other,total=0'),
			visual.replace('disabled', 'onclick={()=>fetch("/") }')
		])
			expect(verifyUi(plan, wave(invalid), { shared: [] })).not.toEqual([]);
		expect(wiringSheet(plan)).toContain('Missing factory');
		const planPath = 'plans/Cart/plan.json',
			wiringPath = 'plans/Cart/ui-wiring.json';
		const bytes = JSON.stringify({ name: 'Cart' });
		write(repo.root, planPath, bytes);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'approve plan');
		const planCommit = repo.git('rev-parse', 'HEAD');
		write(repo.root, wiringPath, JSON.stringify(plan));
		repo.git('add', '.');
		repo.git('commit', '-qm', 'approve mappings');
		const request = {
			name: 'Cart',
			planPath,
			planCommit,
			planSha256: digest(bytes),
			wiringPath,
			wiringCommit: repo.git('rev-parse', 'HEAD')
		};
		expect(readWiring(repo.root, request)).toEqual(plan);
		expect(() => bindUi(plan, path, { read: vi.fn(), dispatch: vi.fn() })).toThrow(/registration/i);
		expect(() => bindingModule(plan)).toThrow(/registration/i);
		expect(
			planUi(repo.root, 'Cart', inventory, { bindings: bindings.slice(1), states }).issues.join(' ')
		).toContain('Unmapped action');
		expect(
			planUi(repo.root, 'Cart', inventory, {
				bindings: bindings.map((b) => ({ ...b, step: 'unresolved' })),
				states
			}).issues.length
		).toBeGreaterThan(0);
		write(repo.root, planPath, JSON.stringify({ name: 'Cart', rev: 2 }));
		repo.git('add', '.');
		repo.git('commit', '-qm', 'different page revision');
		expect(() =>
			readWiring(repo.root, { ...request, wiringCommit: repo.git('rev-parse', 'HEAD') })
		).toThrow();
	}));

test('plain anchors satisfy only exact safe planned routes without callbacks', () =>
	withTempRepo((repo) => {
		ready(repo.root);
		const routeInventory = [...inventory, { tag: 'a', selector: '#tasks', href: '/tasks' }];
		const route = {
			kind: 'route',
			label: 'Tasks',
			selector: '#tasks',
			prop: 'goTasks',
			component: path,
			factory: 'route',
			step: '/tasks',
			port: 'navigate'
		};
		const plan = planUi(repo.root, 'Cart', routeInventory, {
			bindings: [...bindings, route],
			states
		});
		expect(plan.issues).toEqual([]);
		const plain = source + '<a href="/tasks">Tasks</a>';
		expect(verifyUi(plan, wave(plain))).toEqual([]);
		expect(verifyUi(plan, wave(plain), { shared: [] })).toEqual([]);
		expect(buildInstructions(plan, false)).toContain('<a href="/tasks">');
		expect(buildInstructions(plan, true)).toContain('<a href="/tasks">');
		for (const bad of [
			source,
			source + '<a href="/other">Other</a>',
			plain + '<a href="/unplanned">Again</a>',
			source + '<a href="https://evil.example/tasks">X</a>',
			source + '<a href="//evil.example/tasks">X</a>',
			source + '<a href="javascript:alert(1)">X</a>',
			source + '<a href="/tasks" onclick={openCart}>X</a>',
			source + '<a href="/tasks" data-action="goTasks">X</a>',
			source + '<a href={`/tasks/${total}`}>X</a>',
			source + '<a>Tasks</a>'
		]) {
			expect(verifyUi(plan, wave(bad)), bad).not.toEqual([]);
		}
		for (const bad of [
			source + '<a href="/other">Other</a>',
			source + '<a href="https://evil.example/tasks">X</a>',
			source + '<a href="//evil.example/tasks">X</a>',
			source + '<a href="javascript:alert(1)">X</a>',
			source + '<a href="/tasks" onclick={openCart}>X</a>',
			source + '<a href="/tasks" data-action="goTasks">X</a>',
			source + '<a href={`/tasks/${total}`}>X</a>',
			source + '<a>Tasks</a>'
		]) {
			expect(verifyUi(plan, wave(bad), { shared: [] }), bad).not.toEqual([]);
		}
		expect(verifyUi(plan, wave(source + '<a href="/other">Other</a>')).join()).toContain(
			'Unplanned plain route on a: /other'
		);
		expect(verifyUi(plan, wave(source + '<a href="javascript:alert(1)">X</a>')).join()).toContain(
			'Unsafe plain route on a'
		);
		const unsafe = planUi(repo.root, 'Cart', routeInventory, {
			bindings: [...bindings, { ...route, step: '//evil.example/tasks' }],
			states
		});
		expect(
			verifyUi(unsafe, wave(source + '<a href="//evil.example/tasks">X</a>')).length
		).toBeGreaterThan(0);
	}));
test('allows inline type specifiers but reports a runtime component import in a draft', () =>
	withTempRepo((repo) => {
		const plan = planUi(repo.root, 'Cart', inventory, { bindings, states });
		const withImport = (prefix: string) =>
			source.replace('let {openCart', prefix + '; let {openCart');
		expect(
			verifyUi(plan, wave(withImport('import { type Row } from "./row.types"')), { shared: [] })
		).toEqual([]);
		expect(
			verifyUi(plan, wave(withImport('import Tile from "./Tile.svelte"')), { shared: [] }).join()
		).toMatch(/runtime import/i);
	}));
test('non-draft prompt pins the exact $props shape with a per-path example the parser accepts', () =>
	withTempRepo((repo) => {
		ready(repo.root);
		const routeInventory = [...inventory, { tag: 'a', selector: '#tasks', href: '/tasks' }];
		const route = {
			kind: 'route',
			label: 'Tasks & <Projects> {now}',
			selector: '#tasks',
			prop: 'goTasks',
			component: path,
			factory: 'route',
			step: '/tasks',
			port: 'navigate'
		};
		const plan = planUi(repo.root, 'Cart', routeInventory, {
			bindings: [...bindings, route],
			states
		});
		expect(plan.issues).toEqual([]);
		const prompt = buildInstructions(plan, false);
		const example = [
			'<script lang="ts">import type { CartProps } from \'./Cart.types\';let {openCart,total}: CartProps = $props();</script>',
			'<button type="button" data-action="openCart" onclick={openCart}>Open cart</button>',
			'<span data-field="total">{total}</span>',
			'<a href="/tasks">Tasks &amp; &lt;Projects&gt; &#123;now&#125;</a>'
		].join('\n');
		expect(prompt).toContain('Example for ' + path + ':\n' + example);
		expect(verifyUi(plan, wave(example))).toEqual([]);
		for (const phrase of [
			'let { ... }: <ComponentName>Props = $props();',
			"import type { <ComponentName>Props } from './<ComponentName>.types';",
			'No defaults',
			'no alias',
			'no rest',
			'No runtime imports and no other runtime logic',
			'exactly one direct event',
			'Display each field directly'
		])
			expect(prompt, phrase).toContain(phrase);
		expect(prompt).not.toContain('or the appropriate event');
		expect(buildInstructions(plan, true)).not.toContain('Props = $props()');
	}));
test('shell prompt and strict validator keep the nested slot, exact routes and active pathname', () =>
	withTempRepo((repo) => {
		ready(repo.root);
		const shellPath = 'src/HubPagesShell.svelte';
		const shellInventory = [
			{ tag: 'a', selector: '#brand-logo', href: '/home' },
			{ tag: 'a', selector: '#nav-home', href: '/home' },
			{ tag: 'a', selector: '#nav-tasks', href: '/tasks' },
			{ tag: 'button', selector: '#scope-work' },
			{ tag: 'button', selector: '#scope-personal' },
			{ tag: 'button', selector: '#account-btn' },
			{ tag: 'button', selector: '#chief-btn' },
			{ tag: 'button', selector: '#nav-more' },
			{ tag: 'span', selector: '#account-btn .avatar', field: 'accountIdentityNameAvatar' },
			{ tag: 'div', selector: 'div.scope', field: 'activeScopeWorkPersonal' }
		];
		const routeBinding = (prop: string, selector: string, label: string, href: string) => ({
			kind: 'route',
			label,
			selector,
			prop,
			component: shellPath,
			factory: 'route',
			step: href,
			port: 'navigate'
		});
		const actionBinding = (prop: string, selector: string, label: string) => ({
			kind: 'action',
			label,
			selector,
			prop,
			component: shellPath,
			factory,
			step,
			port: 'open'
		});
		const fieldBinding = (prop: string, selector: string, label: string) => ({
			kind: 'field',
			label,
			selector,
			prop,
			component: shellPath,
			factory,
			step,
			port: 'balance'
		});
		const shellBindings = [
			routeBinding('harnessLogoHome', '#brand-logo', 'Harness', '/home'),
			routeBinding('home', '#nav-home', 'Home', '/home'),
			routeBinding('tasks', '#nav-tasks', 'Tasks', '/tasks'),
			actionBinding('workScope', '#scope-work', 'Work'),
			actionBinding('personalScope', '#scope-personal', 'Personal'),
			actionBinding('account', '#account-btn', 'Account'),
			actionBinding('chiefOfStaff', '#chief-btn', 'Chief of Staff'),
			actionBinding('morePhone', '#nav-more', 'More'),
			fieldBinding('accountIdentityNameAvatar', '#account-btn .avatar', 'Account avatar'),
			fieldBinding('activeScopeWorkPersonal', 'div.scope', 'Workspace scope')
		];
		const plan = planUi(repo.root, 'HubPagesShell', shellInventory, {
			bindings: shellBindings,
			states
		});
		expect(plan.issues).toEqual([]);
		const waveShell = (content: string) =>
			JSON.stringify({ files: [{ path: shellPath, content }] });
		const homeActive = `pathname === "/home" || pathname === "/"`;
		const shellExample = [
			'<script lang="ts">import type { HubPagesShellProps } from \'./HubPagesShell.types\';let {workScope,personalScope,account,chiefOfStaff,morePhone,accountIdentityNameAvatar,activeScopeWorkPersonal,children,pathname}: HubPagesShellProps = $props();</script>',
			`<a href="/home" aria-current={${homeActive} ? 'page' : undefined}>Harness</a>`,
			`<a href="/home" aria-current={${homeActive} ? 'page' : undefined}>Home</a>`,
			`<a href="/tasks" aria-current={pathname === "/tasks" ? 'page' : undefined}>Tasks</a>`,
			'<button type="button" data-action="workScope" onclick={workScope}>Work</button>',
			'<button type="button" data-action="personalScope" onclick={personalScope}>Personal</button>',
			'<button type="button" data-action="account" onclick={account}>Account</button>',
			'<button type="button" data-action="chiefOfStaff" onclick={chiefOfStaff}>Chief of Staff</button>',
			'<button type="button" data-action="morePhone" onclick={morePhone}>More</button>',
			'<span data-field="accountIdentityNameAvatar">{accountIdentityNameAvatar}</span>',
			'<span data-field="activeScopeWorkPersonal">{activeScopeWorkPersonal}</span>',
			'<main class="content">{@render children?.()}</main>'
		].join('\n');
		const prompt = buildInstructions(plan, false);
		expect(prompt).toContain('Example for ' + shellPath + ':\n' + shellExample);
		expect(prompt).toContain('{@render children?.()}');
		expect(prompt).toContain('aria-pressed');
		expect(verifyUi(plan, waveShell(shellExample))).toEqual([]);
		// (B) Shell scope container can drive aria-pressed from activeScopeWorkPersonal without hidden text span
		const dynamicScopeShell = shellExample
			.replace('<span data-field="activeScopeWorkPersonal">{activeScopeWorkPersonal}</span>', '')
			.replace(
				'<button type="button" data-action="workScope" onclick={workScope}>Work</button>\n<button type="button" data-action="personalScope" onclick={personalScope}>Personal</button>',
				'<div class="scope" data-field="activeScopeWorkPersonal"><button type="button" aria-pressed={activeScopeWorkPersonal !== \'personal\'} data-action="workScope" onclick={workScope}>Work</button><button type="button" aria-pressed={activeScopeWorkPersonal === \'personal\'} data-action="personalScope" onclick={personalScope}>Personal</button></div>'
			);
		expect(verifyUi(plan, waveShell(dynamicScopeShell))).toEqual([]);
		expect(
			verifyUi(
				plan,
				waveShell(
					shellExample.replace(
						"import type { HubPagesShellProps } from './HubPagesShell.types';",
						"import { type HubPagesShellProps } from './HubPagesShell.types';"
					)
				)
			)
		).toEqual([]);
		for (const bad of [
			shellExample.replace('<main class="content">{@render children?.()}</main>', ''),
			shellExample.replace('{@render children?.()}', '{@render children()}'),
			shellExample.replace('{@render children?.()}', '{@render account?.()}'),
			shellExample.replace(
				'{@render children?.()}',
				'{@render children?.()}{@render children?.()}'
			),
			shellExample.replace(',children,pathname}', ',pathname}'),
			shellExample.replace(',children,pathname}', ',children}'),
			shellExample.replace(/ aria-current=\{[^}]*\}/g, ''),
			// Shell allows `import { page } from '$app/state'` for routeFallbackFromAppState, but still refuses navigation/runtime imports like $app/navigation.
			shellExample.replace(
				"import type { HubPagesShellProps } from './HubPagesShell.types';",
				"import { goto } from '$app/navigation';"
			),
			shellExample.replace(
				"import type { HubPagesShellProps } from './HubPagesShell.types';",
				"import HubPagesShellProps from './HubPagesShell.types';"
			),
			shellExample.replace(
				"import type { HubPagesShellProps } from './HubPagesShell.types';",
				"import type { Snippet } from 'svelte';"
			),
			shellExample.replace('href="/tasks"', 'href="/other"'),
			shellExample.replace('onclick={workScope}', 'onclick={() => { console.log(1); workScope(); }}')
		]) {
			expect(verifyUi(plan, waveShell(bad)), bad).not.toEqual([]);
		}
		const cart = ready(repo.root);
		const cartSlot = source
			.replace('let {openCart,total}', 'let {openCart,total,children}')
			.replace('</script>', '</script>{@render children?.()}');
		expect(verifyUi(cart, wave(cartSlot))).not.toEqual([]);
	}));
test('the published plan includes the exact source paths and parts needed by the build command', () =>
	withTempRepo((repo) => {
		const plan = ready(repo.root);
		const pinned = buildableUiPlan(plan);
		expect(pinned).toMatchObject({
			schemaVersion: 1,
			name: 'Cart',
			parts: ['Cart'],
			sections: [{ id: 'Cart', path, componentName: 'Cart' }],
			shared: [],
			uiWiring: plan
		});
		expect(pinned.sections[0].content).toContain('openCart');
	}));

test('Scheduled dispatches fresh source input from each filter in both binding adapters', () => {
	const filters = ['all','tracker','claude'];
	const bindings = filters.map(prop=>({prop,kind:'action',factory:'ReadScheduled',step:'read-scheduled',port:'source',component:'Scheduled',moduleSha256:'a'.repeat(64),definitionSha256:'b'.repeat(64)}));
	const plan = {bindings,issues:[]} as unknown as Parameters<typeof bindUi>[0];
	const generated = new Function(bindingModule(plan).replace('export function bind','function bind')+';return bind;')();
	for (const bind of [bindUi.bind(null,plan),generated]) {
		const dispatch = vi.fn();
		const props = bind('Scheduled',{read:vi.fn(),dispatch});
		for(const source of filters) {
			props[source]({cursor:'previous',target:'button'});
			expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({prop:source}),{source});
		}
	}
});

test('verifier rejects direct array/object text rendering and allows only safe row actions inside #each', () =>
	withTempRepo((repo) => {
		const pagePath = 'packages/reports/src/built/pages/HubAgentsPage.svelte';
		const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
		const cardPath = 'packages/reports/src/built/components/AgentCard.svelte';
		write(repo.root, 'designs/factories/ReadAgents/factory.json', JSON.stringify({ name: 'ReadAgents', steps: [{ id: 'read-agents', inputs: [], outputs: ['agents'] }] }));
		write(repo.root, 'output/built-factories/ReadAgents/steps/read-agents/read-agents.ts', 'export async function executeReadAgents(){return {agents:[]}}\n');
		write(repo.root, 'designs/factories/OpenAgentChat/factory.json', JSON.stringify({ name: 'OpenAgentChat', steps: [{ id: 'open-agent-chat', inputs: ['agentId'], outputs: [] }] }));
		write(repo.root, 'output/built-factories/OpenAgentChat/steps/open-agent-chat/open-agent-chat.ts', 'export async function executeOpenAgentChat(input){return {ok:Boolean(input.agentId)}}\n');
		const agentRow = { id: 'a1', name: 'Astra', state: 'Running', currentTask: 'Check layout' };
		const plan = planUi(
			repo.root,
			'HubAgentsPage',
			[
				{ tag: 'ul', selector: 'ul.ny-grid', field: 'Agents' },
				{ tag: 'button', selector: 'button#pg-open-chat', label: 'Open chat' },
				{ tag: 'h1', selector: 'h1#ny-title', field: 'PageHeading' },
				{ tag: 'div', selector: 'main .ny-grid', field: 'AgentCard' }
			],
			{
				bindings: [
					{ kind: 'field', selector: 'ul.ny-grid', label: 'Agents', component: pagePath, prop: 'agents', factory: 'ReadAgents', step: 'read-agents', port: 'agents', apiRequest: 'GET /api/agents' },
					{ kind: 'action', selector: 'button#pg-open-chat', label: 'Open chat', component: cardPath, prop: 'openChat', factory: 'OpenAgentChat', step: 'open-agent-chat', port: 'agentId', apiRequest: 'POST /api/hub-home/chat' },
					{ kind: 'field', selector: 'h1#ny-title', label: 'PageHeading', component: headingPath, prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' },
					{ kind: 'field', selector: 'main .ny-grid', label: 'AgentCard', component: cardPath, prop: 'agent', factory: 'ReadAgents', step: 'read-agents', port: 'agents', apiRequest: 'GET /api/agents' }
				],
				states: uiStates.map((name) => ({
					name,
					when: name,
					shows: name,
					fixtureProps: {
						[pagePath]: { agents: name === 'empty' ? [] : [agentRow] },
						[headingPath]: { title: 'Agents' },
						[cardPath]: { agent: agentRow }
					}
				}))
			}
		);
		expect(plan.issues).toEqual([]);
		const headingSrc = `<script lang="ts">import type { PageHeadingProps } from './PageHeading.types';let {title}: PageHeadingProps = $props();</script><h1 data-field="title">{title}</h1>`;
		const goodCardSrc = `<script lang="ts">import type { AgentCardProps } from './AgentCard.types';let {agent,openChat}: AgentCardProps = $props();</script><article data-field="agent"><h2>{agent.name}</h2><button type="button" data-action="openChat" onclick={openChat}>Open chat</button></article>`;
		const badCardSrc = `<script lang="ts">import type { AgentCardProps } from './AgentCard.types';let {agent,openChat}: AgentCardProps = $props();</script><span data-field="agent">{agent}</span><button type="button" data-action="openChat" onclick={openChat}>Open chat</button>`;
		const bundle = (pageSrc: string, cardSrc = goodCardSrc) =>
			JSON.stringify({
				files: [
					{ path: pagePath, content: pageSrc },
					{ path: headingPath, content: headingSrc },
					{ path: cardPath, content: cardSrc }
				]
			});
		const pageShell = (body: string) =>
			`<script lang="ts">import type { HubAgentsPageProps } from './HubAgentsPage.types';import PageHeading from '../components/PageHeading.svelte';import AgentCard from '../components/AgentCard.svelte';let {agents,openChat}: HubAgentsPageProps = $props();</script><PageHeading title="Agents" />${body}`;
		const pageActionPlan = {
			...plan,
			bindings: plan.bindings.map((b) => (b.prop === 'openChat' ? { ...b, component: pagePath } : b))
		};
		const pageActionCardSrc = `<script lang="ts">import type { AgentCardProps } from './AgentCard.types';let {agent}: AgentCardProps = $props();</script><article data-field="agent"><h2>{agent.name}</h2></article>`;
		const pageActionShell = (body: string) =>
			`<script lang="ts">import type { HubAgentsPageProps } from './HubAgentsPage.types';import PageHeading from '../components/PageHeading.svelte';import AgentCard from '../components/AgentCard.svelte';let {agents,openChat}: HubAgentsPageProps = $props();</script><PageHeading title="Agents" />${body}`;
		// Good: card-owned openChat on AgentCard forwarded from page
		expect(
			verifyUi(
				plan,
				bundle(pageShell('<ul data-field="agents">{#each agents as row (row.id)}<li><AgentCard agent={row} openChat={openChat} /></li>{/each}</ul>'))
			)
		).toEqual([]);
		// Good: #each + safe row action (row) and (row.id)
		expect(
			verifyUi(
				pageActionPlan,
				bundle(pageActionShell('<ul data-field="agents">{#each agents as row (row.id)}<li><AgentCard agent={row} /><button type="button" data-action="openChat" onclick={() => openChat(row)}>Open chat</button></li>{/each}</ul>'), pageActionCardSrc)
			)
		).toEqual([]);
		expect(
			verifyUi(
				pageActionPlan,
				bundle(pageActionShell('<ul data-field="agents">{#each agents as row (row.id)}<li><AgentCard agent={row} /><button type="button" data-action="openChat" onclick={() => openChat(row.id)}>Open chat</button></li>{/each}</ul>'), pageActionCardSrc)
			)
		).toEqual([]);
		// Bad: direct text rendering of array prop or object prop
		expect(
			verifyUi(
				plan,
				bundle(pageShell('<span data-field="agents">{agents}</span><AgentCard agent={null} />'))
			)
		).not.toEqual([]);
		expect(
			verifyUi(
				plan,
				bundle(
					pageShell('<ul data-field="agents">{#each agents as row (row.id)}<li><AgentCard agent={row} /></li>{/each}</ul>'),
					badCardSrc
				)
			)
		).not.toEqual([]);
		// Bad: unsafe arrows / calls
		for (const badBody of [
			'<ul data-field="agents">{#each agents as row (row.id)}<li><AgentCard agent={row} /><button type="button" data-action="openChat" onclick={() => openChat(row.name)}>Open chat</button></li>{/each}</ul>',
			'<ul data-field="agents">{#each agents as row (row.id)}<li><HubAgentCard agent={row} /><button type="button" data-action="openChat" onclick={() => openChat(other)}>Open chat</button></li>{/each}</ul>',
			'<ul data-field="agents">{#each agents as row (row.id)}<li><HubAgentCard agent={row} /><button type="button" data-action="openChat" onclick={() => openChat()}>Open chat</button></li>{/each}</ul>',
			'<ul data-field="agents">{#each agents as row (row.id)}<li><HubAgentCard agent={row} /></li>{/each}</ul><button type="button" data-action="openChat" onclick={() => openChat(row)}>Open chat</button>'
		]) {
			expect(verifyUi(pageActionPlan, bundle(pageActionShell(badBody), pageActionCardSrc)), badBody).not.toEqual([]);
		}
		// Prompt checks: design HTML+CSS, scalar-only rule, array/object shapes from AgentsData + fixtures
		const withDesign = {
			...plan,
			design: [{ viewport: 'desktop' as const, html: '<main class="ny"><ul class="ny-grid"></ul></main>', css: 'main .ny-grid{display:grid}' }]
		};
		const prompt = buildInstructions(withDesign, false, process.cwd());
		expect(prompt).toContain('reproduce this design exactly');
		expect(prompt).toContain('<main class="ny"><ul class="ny-grid"></ul></main>');
		expect(prompt).toContain('main .ny-grid{display:grid}');
		expect(prompt).toContain('scalar');
		expect(prompt).toContain('AgentSummary');
		expect(prompt).toContain('currentTask');
		expect(prompt).toContain('Per-file prop ownership');
		expect(prompt).toContain(`${pagePath}: fields=[agents], actions=[], routes=[]`);
		expect(prompt).toContain(`${headingPath}: fields=[title], actions=[], routes=[]`);
		expect(prompt).toContain(`${cardPath}: fields=[agent], actions=[openChat], routes=[]`);
		expect(prompt).not.toContain('<span data-field="agents">{agents}</span>');
	}));

test('source check and part-tester rendered-text check reject unstyled pages, action-as-text, function source, and [object Object]', async () => {
	const { renderedTextIssues } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiPageProof'
	);
	expect(renderedTextIssues('() => {} 0').length).toBeGreaterThan(0);
	expect(renderedTextIssues('Agents [object Object]').length).toBeGreaterThan(0);
	expect(renderedTextIssues('function openChat() {}').length).toBeGreaterThan(0);
	expect(renderedTextIssues('Agents 4 Open chat')).toEqual([]);

	await withTempRepo((repo) => {
		const plan = ready(repo.root);
		const withDesign = {
			...plan,
			design: [
				{
					viewport: 'desktop' as const,
					html: '<main class="ny"><div class="ny-wrap"><button class="ny-review">Open</button></div></main>',
					css: 'main .ny-wrap{max-width:1208px}main .ny-review{border-radius:999px}'
				}
			]
		};
		const styledGood =
			`<script lang="ts">import type { CartProps } from './Cart.types';let {openCart,total}: CartProps = $props();</script>` +
			`<main class="ny"><div class="ny-wrap"><button type="button" class="ny-review" data-action="openCart" onclick={openCart}>Open</button><span data-field="total">{total}</span></div></main>` +
			`<style>main{width:100%}main .ny-wrap{max-width:1208px}main .ny-review{border-radius:999px}</style>`;
		expect(verifyUi(withDesign, wave(styledGood))).toEqual([]);

		// Unstyled: no <style> and no design classes
		const unstyled =
			`<script lang="ts">import type { CartProps } from './Cart.types';let {openCart,total}: CartProps = $props();</script>` +
			`<div><button type="button" data-action="openCart" onclick={openCart}>Open</button><span data-field="total">{total}</span></div>`;
		const unstyledIssues = verifyUi(withDesign, wave(unstyled));
		expect(unstyledIssues.some((i) => /unstyled|<style>/i.test(i))).toBe(true);
		expect(unstyledIssues.some((i) => /design classes/i.test(i))).toBe(true);

		// Action prop printed as text (renders () => {} at runtime)
		const actionAsText = styledGood.replace('>{total}</span>', '>{total} {openCart}</span>');
		expect(verifyUi(withDesign, wave(actionAsText)).some((i) => /function source|action prop/i.test(i))).toBe(true);

		// Literal () => {} or [object Object] in template text
		const literalFn = styledGood.replace('Open</button>', "{'() => {} 0'}</button>");
		expect(verifyUi(withDesign, wave(literalFn)).some((i) => /function source|\[object Object\]/i.test(i))).toBe(true);
		const literalObj = styledGood.replace('Open</button>', '[object Object]</button>');
		expect(verifyUi(withDesign, wave(literalObj)).some((i) => /function source|\[object Object\]/i.test(i))).toBe(true);
	});
});

test('forwarding a planned field to a catalog component satisfies field usage, CardFrame accepts children slot, and undeclared identifiers are rejected', async () => {
	const { renderedCardIssues } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiPageProof'
	);
	expect(renderedCardIssues([{ text: 'Astra' }, { text: '' }]).some((i) => /empty card/i.test(i))).toBe(true);
	expect(
		renderedCardIssues([{ text: 'Task A' }, { text: 'Task B' }, { text: 'Task A' }, { text: 'Task B' }], 2).some((i) =>
			/duplicate|twice/i.test(i)
		)
	).toBe(true);
	expect(renderedCardIssues([{ text: 'Task A' }, { text: 'Task B' }], 2)).toEqual([]);

	await withTempRepo((repo) => {
		const pagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
		const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
		const cardPath = 'packages/reports/src/built/components/ScheduledCard.svelte';
		const calendarPath = 'packages/reports/src/built/components/ScheduledCalendar.svelte';
		write(
			repo.root,
			'designs/factories/ReadScheduled/factory.json',
			JSON.stringify({ name: 'ReadScheduled', steps: [{ id: 'read-scheduled', inputs: ['source'], outputs: ['runs'] }] })
		);
		write(
			repo.root,
			'output/built-factories/ReadScheduled/steps/read-scheduled/read-scheduled.ts',
			'export async function executeReadScheduled(){return {runs:[]}}\n'
		);
		write(
			repo.root,
			'designs/factories/OpenAgentChat/factory.json',
			JSON.stringify({ name: 'OpenAgentChat', steps: [{ id: 'open-agent-chat', inputs: ['agentId'], outputs: [] }] })
		);
		write(
			repo.root,
			'output/built-factories/OpenAgentChat/steps/open-agent-chat/open-agent-chat.ts',
			'export async function executeOpenAgentChat(){return {}}\n'
		);
		const plan = planUi(
			repo.root,
			'HubScheduledPage',
			[
				{ tag: 'ul', selector: 'ul.ny-grid', field: 'Scheduled' },
				{ tag: 'h1', selector: 'h1#ny-title', field: 'PageHeading' },
				{ tag: 'div', selector: 'main .ny-grid', field: 'ScheduledCard' }
			],
			{
				bindings: [
					{ kind: 'field', selector: 'ul.ny-grid', label: 'Scheduled', component: pagePath, prop: 'scheduled', factory: 'ReadScheduled', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/scheduled' },
					{ kind: 'field', selector: 'h1#ny-title', label: 'PageHeading', component: headingPath, prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' },
					{ kind: 'field', selector: 'main .ny-grid', label: 'ScheduledCard', component: cardPath, prop: 'title', factory: 'ReadScheduled', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/scheduled' }
				],
				states: uiStates.map((name) => ({
					name,
					when: name,
					shows: name,
					fixtureProps: {
						[pagePath]: { scheduled: name === 'empty' ? [] : [{ id: 's1', title: 'Morning sync' }] },
						[headingPath]: { title: 'Scheduled' },
						[cardPath]: { title: 'Upcoming' }
					}
				}))
			}
		);
		const headingSrc = `<script lang="ts">import type { PageHeadingProps } from './PageHeading.types';let {title}: PageHeadingProps = $props();</script><h1 data-field="title">{title}</h1>`;
		const cardSrc = `<script lang="ts">import type { ScheduledCardProps } from './ScheduledCard.types';let {title,openChat}: ScheduledCardProps = $props();</script><section data-field="title"><h2>{title}</h2><button type="button" data-action="openChat" onclick={openChat}>Open chat</button></section>`;
		const calendarSrc = `<script lang="ts">let { scheduled = [] }: { scheduled?: Array<{title?: string}> } = $props();</script><ul>{#each scheduled as row}<li>{row.title}</li>{/each}</ul>`;
		const goodPageSrc = `<script lang="ts">import PageHeading from '../components/PageHeading.svelte';import ScheduledCard from '../components/ScheduledCard.svelte';import ScheduledCalendar from '../components/ScheduledCalendar.svelte';let {scheduled = [],loading = false,loadError = null,referenceDate = '',openChatUnavailableReason = null,all = () => {},tracker = () => {},claude = () => {},openChat = () => {},closeDetail = () => {},nextRange = () => {},prevRange = () => {},today = () => {},viewWeek = () => {},viewMonth = () => {},selectRun = () => {},onRetry = () => {},openEarlierRuns = () => {}}: {scheduled?: Array<{source?: string;title?: string}>;loading?: boolean;loadError?: string | null;referenceDate?: string;openChatUnavailableReason?: string | null;all?: () => void;tracker?: () => void;claude?: () => void;openChat?: () => void;closeDetail?: () => void;nextRange?: () => void;prevRange?: () => void;today?: () => void;viewWeek?: () => void;viewMonth?: () => void;selectRun?: () => void;onRetry?: () => void;openEarlierRuns?: () => void} = $props();let activeFilter = $state('all');</script><PageHeading title="Scheduled" /><div data-field="loading">{loading ? 'Loading' : ''}</div><div data-field="loadError">{loadError ?? ''}</div><div data-field="openChatUnavailableReason">{openChatUnavailableReason ?? ''}</div><div data-field="referenceDate">{referenceDate}</div><button type="button" data-action="all" aria-pressed={activeFilter === 'all'} onclick={() => { activeFilter = 'all'; all(); }}>All</button><button type="button" data-action="tracker" aria-pressed={activeFilter === 'tracker'} onclick={() => { activeFilter = 'tracker'; tracker(); }}>Tracker</button><button type="button" data-action="claude" aria-pressed={activeFilter === 'claude'} onclick={() => { activeFilter = 'claude'; claude(); }}>Claude</button><button type="button" data-action="prevRange" onclick={prevRange}>Prev</button><button type="button" data-action="today" onclick={today}>Today</button><button type="button" data-action="nextRange" onclick={nextRange}>Next</button><button type="button" data-action="viewWeek" onclick={viewWeek}>Week</button><button type="button" data-action="viewMonth" onclick={viewMonth}>Month</button><button type="button" data-action="closeDetail" onclick={closeDetail}>Close</button><button type="button" data-action="onRetry" onclick={onRetry}>Try again</button><button type="button" data-action="openEarlierRuns" onclick={openEarlierRuns}>Earlier runs</button><button type="button" data-action="selectRun" onclick={selectRun}>Select</button><ScheduledCalendar scheduled={scheduled.filter((r) => activeFilter === 'all' || r.source === activeFilter)} /><ScheduledCard title={scheduled.filter((r) => activeFilter === 'all' || r.source === activeFilter)} openChat={openChat} />`;
		expect(
			verifyUi(
				{ ...plan, issues: [] },
				JSON.stringify({
					files: [
						{ path: pagePath, content: goodPageSrc },
						{ path: headingPath, content: headingSrc },
						{ path: cardPath, content: cardSrc },
						{ path: calendarPath, content: calendarSrc }
					]
				})
			)
		).toEqual([]);

		// Undeclared identifier passed to child (e.g., submitAnswer not in $props()) -> ReferenceError caught at code-part
		const undeclaredChildProp = goodPageSrc.replace('openChat={openChat} />', 'openChat={openChat} extra={submitAnswer} />');
		expect(
			verifyUi(
				{ ...plan, issues: [] },
				JSON.stringify({
					files: [
						{ path: pagePath, content: undeclaredChildProp },
						{ path: headingPath, content: headingSrc },
						{ path: cardPath, content: cardSrc },
						{ path: calendarPath, content: calendarSrc }
					]
				})
			).some((i) => /undeclared identifier submitAnswer/i.test(i))
		).toBe(true);

		// Agents prompt must NOT instruct adding a count pill that the design lacks
		const agentsPrompt = buildInstructions({ ...plan, target: 'HubAgentsPage' }, false);
		expect(agentsPrompt).not.toContain('Show the count as {agents.length}');
		expect(agentsPrompt).toContain('Never add elements that the approved design lacks');
	});
});
