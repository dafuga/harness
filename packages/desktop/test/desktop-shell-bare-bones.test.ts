import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';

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
		expect(lines.length, `${rel} should stay a thin route wrapper (<= 20 lines)`).toBeLessThanOrEqual(
			20
		);
		expect(source, `${rel} must not contain inline <style> blocks`).not.toContain('<style');
		expect(source, `${rel} must not manage inline $state`).not.toMatch(/\$state\s*[<(]/);
		expect(source, `${rel} must not manage inline $effect`).not.toMatch(/\$effect\s*\(/);
	}
});

test('Desktop/iOS shell exposes the shared Duet Tasks route', () => {
	const tasksRoute = readFileSync(join(ROUTES_DIR, 'tasks', '+page.svelte'), 'utf8');
	expect(tasksRoute).toContain('DesktopTasksRouteView');
});
