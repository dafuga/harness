import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import DesktopTasksRouteView from '../src/components/projects-sessions/DesktopTasksRouteView.svelte';

const native = vi.hoisted(() => ({
	source: undefined as { settled: boolean; home: null } | undefined,
	url: new URL('https://localhost/tasks')
}));
vi.mock('../src/lib/stores/projects-sessions/nativeHome.svelte', () => ({
	sharedNativeHome: () => native.source
}));
vi.mock('$app/state', () => ({
	page: {
		get url() {
			return native.url;
		}
	}
}));

const DESKTOP_ROOT = resolve(import.meta.dirname, '..');
const ROUTES_DIR = join(DESKTOP_ROOT, 'src', 'routes');

function listPages(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...listPages(full));
		else if (entry.name === '+page.svelte') out.push(full);
	}
	return out.sort();
}

test('every Desktop/iOS +page.svelte route is a bare-bones template wrapper without inline state or styles', () => {
	const pages = listPages(ROUTES_DIR);
	expect(pages.length).toBeGreaterThanOrEqual(9);
	for (const file of pages) {
		const rel = relative(DESKTOP_ROOT, file).replace(/\\/g, '/');
		const source = readFileSync(file, 'utf8');
		const lines = source.trim().split('\n');
		expect(
			lines.length,
			`${rel} should stay a thin route wrapper (<= 20 lines)`
		).toBeLessThanOrEqual(20);
		expect(source, `${rel} must not contain inline <style> blocks`).not.toContain('<style');
		expect(source, `${rel} must not manage inline $state`).not.toMatch(/\$state\s*[<(]/);
		expect(source, `${rel} must not manage inline $effect`).not.toMatch(/\$effect\s*\(/);
	}
});

test('Desktop/iOS shell exposes the shared Duet Tasks route', () => {
	const tasksRoute = readFileSync(join(ROUTES_DIR, 'tasks', '+page.svelte'), 'utf8');
	expect(tasksRoute).toContain('DesktopTasksRouteView');
});

test.each([
	[undefined, 'Tasks unavailable'],
	[{ settled: false, home: null }, 'Loading tasks'],
	[{ settled: true, home: null }, 'Tasks unavailable']
] as const)('native Tasks without a snapshot (%j) shows only its source state', (source, label) => {
	native.source = source;
	const html = render(DesktopTasksRouteView).body;
	expect(html).toContain(label);
	expect(html).not.toContain('<button');
});

test('native demo Tasks renders the shared Tasks page without a source', () => {
	native.source = undefined;
	native.url = new URL('https://localhost/tasks?demo=1');
	const html = render(DesktopTasksRouteView).body;
	native.url = new URL('https://localhost/tasks');
	expect(html).toContain('data-part="TasksPage"');
	expect(html).not.toContain('Tasks unavailable');
});
