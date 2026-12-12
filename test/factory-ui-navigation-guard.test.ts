import { expect, test } from 'vitest';
import { assertUiNavigation } from '../src/commands/development-tooling/factory-command/uiBuildNavigation';

const path = 'src/Board.svelte';
const second = 'src/Frame.svelte';
const links = [
	{ label: 'Open inbox', href: '/?view=needs-you' },
	{ label: 'View task', href: '/?page=tasks' },
	{ label: 'View tasks', href: '/?page=tasks' },
	{ label: 'View agents', href: '/?page=agents' }
];
const row = { path, links, callbacks: [], shellControls: ['scope switch'] };
const navigation = [row, { path: second, links: [], callbacks: [], shellControls: [] }];
const check = (content: string, target = path) =>
	assertUiNavigation(navigation, JSON.stringify({ files: [{ path: target, content }] }));

test.each(links)('accepts a pinned $label destination', ({ href, label }) => {
	expect(() =>
		check(
			'<a data-sveltekit-reload href="' +
				href +
				'"><span>' +
				label +
				'</span><span aria-hidden="true">→</span></a>'
		)
	).not.toThrow();
});
test('accepts direct literal expressions, escaped text, snippets and unrelated static content', () => {
	expect(() =>
		check(
			'<script lang="ts">const message = "/tasks";</script><div>{@render footer?.()}<a href={\'/?page=tasks\'}>View tasks</a></div>'
		)
	).not.toThrow();
});
test.each([
	'/inbox',
	'/tasks',
	'/agents',
	'/?page=task',
	'/?page=tasks#other',
	'/?view=needs-you&extra=1',
	'//elsewhere.invalid',
	'https://elsewhere.invalid',
	'javascript:alert(1)',
	'/',
	''
])('refuses unapproved literal %s', (href) => {
	expect(() => check('<a href="' + href + '">View tasks</a>')).toThrow(/navigation/i);
});
test.each([
	'<a href="/?view=needs-you">View tasks</a>',
	'<a aria-label="View tasks" href="/?view=needs-you">Open inbox</a>',
	'<a href={card.href}>View tasks</a>',
	'<a href="/?page={page}">View tasks</a>',
	'<a href="/?page=tasks" {...attrs}>View tasks</a>',
	'<a href="/?page=tasks" onclick={reroute}>View tasks</a>',
	'<a href="/?page=tasks" on:click={reroute}>View tasks</a>',
	'<a href="/?page=tasks" ping="/tasks">View tasks</a>',
	'<a href="/?page=tasks" download>View tasks</a>',
	'<form action="/tasks"><button>Go</button></form>',
	'<button formaction="/inbox">Inbox</button>',
	'<svelte:element this={tag} href="/tasks">Tasks</svelte:element>',
	'<script>const cards=[{href:"/inbox"},{href:"/tasks"}];</script><p>Items</p>',
	'<script>const cards=[{href:"/agents"}];</script>{#each cards as card}<a href={card.href}>View agents</a>{/each}',
	'<script>window.location.href="/tasks";</script><p>Items</p>',
	'<script>const nav=globalThis["location"];</script><p>Items</p>',
	'<script>history.pushState({}, "", "/inbox")</script><p>Items</p>',
	'<button onclick={()=>goto("/tasks")}>Go</button>',
	'<button onclick={onOpenInbox}>Go</button>',
	'<button on:click={() => window.open("/tasks")}>Go</button>',
	'<div>{@html anchor}</div>',
	'<svelte:head><base href="https://elsewhere.invalid"/></svelte:head>',
	'<svelte:head><meta http-equiv="refresh" content="0;url=/tasks"/></svelte:head>',
	'<svg><a xlink:href="/tasks">View tasks</a></svg>'
])('rejects unverified or overridden navigation without echoing candidate text: %s', (source) => {
	let error: unknown;
	try {
		check(source);
	} catch (cause) {
		error = cause;
	}
	expect(error).toMatchObject({
		code: 'PART_REVIEW_FAILED',
		message: expect.stringMatching(/navigation/i)
	});
	expect(String(error)).not.toMatch(/<|\/tasks|\/inbox|elsewhere|onOpenInbox/);
});
test('does not transfer routes to a sibling component or a newly created file', () => {
	for (const sibling of [second, 'src/New.svelte'])
		expect(() => check('<a href="/?page=tasks">View tasks</a>', sibling)).toThrow(/navigation/i);
	expect(() => check('<div>No links</div>', 'src/New.svelte')).not.toThrow();
});
test('checks every candidate before dispatching even the first part', () => {
	const files = [
		{ path, content: '<p>First</p>' },
		{ path: second, content: '<a href="/inbox">Open inbox</a>' }
	];
	expect(() => assertUiNavigation(navigation, JSON.stringify({ files }))).toThrow(/navigation/i);
	expect(() => assertUiNavigation([row, row], JSON.stringify({ files: [files[0]] }))).toThrow(
		/navigation/i
	);
});
test('rejects guessed callbacks even when injected into a navigation row', () => {
	const candidate = JSON.stringify({
		files: [{ path, content: '<button onclick={onOpen}>Open</button>' }]
	});
	expect(() => assertUiNavigation([{ ...row, callbacks: ['onOpen'] }], candidate)).toThrow(
		/navigation/i
	);
	expect(() => assertUiNavigation(navigation, candidate)).toThrow(/navigation/i);
});
