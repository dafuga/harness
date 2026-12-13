import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import {
	planUi,
	uiStates
} from '../../../src/commands/development-tooling/factory-command/uiWiringPlan';

export const path = 'src/Cart.svelte';
export const step = 'open-cart';
export const factory = 'CartFactory';
export const modulePath = 'output/built-factories/CartFactory/steps/open-cart/open-cart.ts';
export const inventory = [
	{ tag: 'button', selector: '#open' },
	{ tag: 'span', selector: '#total', field: 'total' }
];
export const bindings = [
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
export const states = uiStates.map((name) => ({
	name,
	when: 'Cart is ' + name,
	shows: 'Show ' + name + ' <cart>'
}));
export const source =
	'<script lang="ts">let {openCart,total}=$props();</script><button data-action="openCart" onclick={openCart}>Open</button><span data-field="total">{total}</span>';
export const wave = (content: string) => JSON.stringify({ files: [{ path, content }] });
export function write(root: string, file: string, text: string) {
	const dest = join(root, file);
	mkdirSync(dirname(dest), { recursive: true });
	writeFileSync(dest, text);
}
export function ready(root: string) {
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
export const tasksRoute = {
	kind: 'route',
	label: 'Tasks',
	selector: '#tasks',
	prop: 'goTasks',
	component: path,
	factory: 'route',
	step: '/tasks',
	port: 'navigate'
};
export function plainRouteBadSources(plain: string) {
	return [
		source,
		source + '<a href="/other">Other</a>',
		plain + '<a href="/tasks">Again</a>',
		source + '<a href="https://evil.example/tasks">X</a>',
		source + '<a href="//evil.example/tasks">X</a>',
		source + '<a href="javascript:alert(1)">X</a>',
		source + '<a href="/tasks" onclick={openCart}>X</a>',
		source + '<a href="/tasks" data-action="goTasks">X</a>',
		source + '<a href={`/tasks/${total}`}>X</a>',
		source + '<a>Tasks</a>'
	];
}
export function plainRouteDraftBadSources() {
	return [
		source + '<a href="/other">Other</a>',
		source + '<a href="https://evil.example/tasks">X</a>',
		source + '<a href="//evil.example/tasks">X</a>',
		source + '<a href="javascript:alert(1)">X</a>',
		source + '<a href="/tasks" onclick={openCart}>X</a>',
		source + '<a href="/tasks" data-action="goTasks">X</a>',
		source + '<a href={`/tasks/${total}`}>X</a>',
		source + '<a>Tasks</a>'
	];
}
export const shellPath = 'src/HubPagesShell.svelte';
export const shellInventory = [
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
function shellRouteBinding(prop: string, selector: string, label: string, href: string) {
	return {
		kind: 'route',
		label,
		selector,
		prop,
		component: shellPath,
		factory: 'route',
		step: href,
		port: 'navigate'
	};
}
function shellActionBinding(prop: string, selector: string, label: string) {
	return {
		kind: 'action',
		label,
		selector,
		prop,
		component: shellPath,
		factory,
		step,
		port: 'open'
	};
}
function shellFieldBinding(prop: string, selector: string, label: string) {
	return {
		kind: 'field',
		label,
		selector,
		prop,
		component: shellPath,
		factory,
		step,
		port: 'balance'
	};
}
export const shellBindings = [
	shellRouteBinding('harnessLogoHome', '#brand-logo', 'Harness', '/home'),
	shellRouteBinding('home', '#nav-home', 'Home', '/home'),
	shellRouteBinding('tasks', '#nav-tasks', 'Tasks', '/tasks'),
	shellActionBinding('workScope', '#scope-work', 'Work'),
	shellActionBinding('personalScope', '#scope-personal', 'Personal'),
	shellActionBinding('account', '#account-btn', 'Account'),
	shellActionBinding('chiefOfStaff', '#chief-btn', 'Chief of Staff'),
	shellActionBinding('morePhone', '#nav-more', 'More'),
	shellFieldBinding('accountIdentityNameAvatar', '#account-btn .avatar', 'Account avatar'),
	shellFieldBinding('activeScopeWorkPersonal', 'div.scope', 'Workspace scope')
];
export function shellExampleSource() {
	const homeActive = `pathname === "/home" || pathname === "/" || pathname === "/needs-you"`;
	return [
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
}
export function shellWave(content: string) {
	return JSON.stringify({ files: [{ path: shellPath, content }] });
}
export function shellBadSources(example: string) {
	const typeImport = "import type { HubPagesShellProps } from './HubPagesShell.types';";
	return [
		example.replace('<main class="content">{@render children?.()}</main>', ''),
		example.replace('{@render children?.()}', '{@render children()}'),
		example.replace('{@render children?.()}', '{@render account?.()}'),
		example.replace('{@render children?.()}', '{@render children?.()}{@render children?.()}'),
		example.replace(',children,pathname}', ',pathname}'),
		example.replace(',children,pathname}', ',children}'),
		example.replace(/ aria-current=\{[^}]*\}/g, ''),
		example.replace(typeImport, "import { page } from '$app/state';"),
		example.replace(typeImport, "import HubPagesShellProps from './HubPagesShell.types';"),
		example.replace(typeImport, "import type { Snippet } from 'svelte';"),
		example.replace('href="/tasks"', 'href="/other"'),
		example.replace('onclick={workScope}', 'onclick={() => workScope()}')
	];
}
