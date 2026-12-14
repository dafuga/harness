import { readFileSync } from 'node:fs';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import HubPagesShell from '../../src/built/components/HubPagesShell.svelte';
import { rewritePreviewHtmlHrefs } from '../../../hub/src/utils/previewHrefRewrite';

vi.mock('$app/state', () => ({ page: { url: new URL('https://mock.invalid/tasks') } }));

const snippet = (label: string) =>
	createRawSnippet(() => ({
		render: () => `<button>MOCK ${label}</button>`
	}));

function shell(pathname?: string) {
	return render(HubPagesShell, {
		props: {
			pathname,
			feedbackAction: snippet('Feedback'),
			activeScopeWorkPersonal: 'personal',
			children: snippet('Answer')
		}
	}).body;
}

function current(html: string) {
	return [...html.matchAll(/<a\b[^>]*aria-current="page"[^>]*>/g)].map(
		([tag]) => tag.match(/data-page="([^"]+)"/)?.[1]
	);
}

test('MOCK route changes select only the list destination across detail and history', () => {
	for (const [path, id] of [
		['/tasks', 'tasks'],
		['/preview/needs-you', 'tasks'],
		['/preview/needs-you/mock-ask?tab=open#answer', 'tasks'],
		['/needs-you/', 'tasks'],
		['/preview/tasks', 'tasks'],
		['/needs-you/mock-ask', 'tasks'],
		['/', 'home']
	]) {
		expect(current(shell(path)), path).toEqual([id, id]);
	}
	expect(current(shell())).toEqual(['tasks', 'tasks']);
	for (const path of ['/needs-you-later', '/preview/needs-you/a/b', '/other/needs-you']) {
		expect(current(shell(path))).toEqual([]);
	}
});

test('MOCK shell retains real links and slots through host preview rewriting', () => {
	const html = shell('/needs-you');
	const preview = rewritePreviewHtmlHrefs(html);
	for (const id of [
		'home',
		'tasks',
		'reminders',
		'agents',
		'projects',
		'scheduled',
		'plans',
		'settings',
		'vault'
	]) {
		expect(html).toContain(`href="/${id}"`);
		expect(preview).toContain(`href="/preview/${id}"`);
	}
	expect(preview).not.toContain('/preview/preview/');
	expect(html).not.toContain('href="/needs-you"');
	expect(html.match(/MOCK Feedback/g)).toHaveLength(1);
	expect(html.slice(0, html.indexOf('</header>'))).not.toContain('MOCK Feedback');
	expect(html.slice(html.indexOf('</main>'))).toMatch(
		/class="corner-actions"[^]*id="chief-btn"[^]*MOCK Feedback[^]*class="tabbar"/
	);
	expect(html).toContain('MOCK Answer');
	expect(html).toMatch(/id="scope-personal"[^>]*aria-pressed="true"/);
	expect(html).toMatch(/id="nav-more"[^>]*aria-expanded="false"/);
	expect(html).toMatch(/id="brand-logo"[^>]*href="\/home"/);
});

test('MOCK More exposes the remaining destinations as links with a native dismissible popover', () => {
	const html = shell('/preview/agents');
	expect(html.indexOf('id="nav-reminders"')).toBeLessThan(html.indexOf('id="nav-agents"'));
	const panel = html.match(/<nav[^>]*id="more-destinations"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? '';
	expect(panel).toContain('popover="auto"');
	expect(html).toContain('popovertarget="more-destinations"');
	expect(current(panel)).toEqual([]);
	expect([...panel.matchAll(/<a[^>]*href="([^"]+)"/g)].map(([, href]) => href)).toEqual([
		'/projects',
		'/scheduled',
		'/plans',
		'/settings',
		'/vault'
	]);
});

test('phone scope and Chief have dedicated space outside the scrollable answers', () => {
	const css = readFileSync(
		new URL('../../src/built/components/HubPagesShell.layout.css', import.meta.url),
		'utf8'
	);
	const phone = css.slice(css.indexOf('@media (max-width: 760px)'));
	expect(phone).toMatch(/\.topbar\s*\{[^}]*display: grid/);
	expect(phone).toMatch(/\.scope\s*\{[^}]*grid-row: 2/);
	expect(phone).toMatch(/\.body-row\s*\{[^}]*flex-direction: column/);
	expect(css).toMatch(/\.corner-actions\s*\{[^}]*flex: none/);
	expect(css).toMatch(/\.content\s*\{[^}]*overflow-y: auto/);
	expect(css).toMatch(/\.nav-item\s*\{[^}]*display: flex/);
});
