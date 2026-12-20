import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';

const HUB_ROOT = resolve(import.meta.dirname, '../..');
const ROUTES_DIR = join(HUB_ROOT, 'src', 'routes');

function listRouteEntries(dir: string, matcher: (name: string) => boolean): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...listRouteEntries(full, matcher));
		else if (matcher(entry.name)) out.push(full);
	}
	return out.sort();
}

test('every Hub +page.svelte route is a bare-bones SvelteKit wrapper without inline state or styles', () => {
	const pages = listRouteEntries(ROUTES_DIR, (name) => name === '+page.svelte');
	expect(pages.map((file) => relative(ROUTES_DIR, file).replaceAll('\\', '/')).sort()).toEqual([
		'(public-site)/about/+page.svelte',
		'+page.svelte',
		'native/[handoffId]/+page.svelte',
		'projects/+page.svelte',
		'reminders/+page.svelte',
		'settings/+page.svelte',
		'tasks/+page.svelte'
	]);
	for (const file of pages) {
		const rel = relative(HUB_ROOT, file).replace(/\\/g, '/');
		const source = readFileSync(file, 'utf8');
		const lines = source.trim().split('\n');
		expect(
			lines.length,
			`${rel} should stay a thin route wrapper (<= 25 lines)`
		).toBeLessThanOrEqual(25);
		expect(source, `${rel} must not contain inline <style> blocks`).not.toContain('<style');
		if (rel !== 'src/routes/tasks/+page.svelte') {
			expect(source, `${rel} must not manage inline $state`).not.toMatch(/\$state\s*[<(]/);
			expect(source, `${rel} must not manage inline $effect`).not.toMatch(/\$effect\s*\(/);
		}
	}
});

test('every Hub +page.server.ts and +server.ts route stays thin and delegates to Harness factories', () => {
	const serverFiles = listRouteEntries(
		ROUTES_DIR,
		(name) => name === '+page.server.ts' || name === '+server.ts'
	);
	expect(serverFiles.length).toBeGreaterThanOrEqual(23);
	for (const file of serverFiles) {
		const rel = relative(HUB_ROOT, file).replace(/\\/g, '/');
		const lines = readFileSync(file, 'utf8').trim().split('\n');
		expect(lines.length, `${rel} should stay thin (<= 15 lines)`).toBeLessThanOrEqual(15);
	}
});

test('Hub root +layout.svelte stays a thin bare-bones SvelteKit shell', () => {
	const layoutPath = join(ROUTES_DIR, '+layout.svelte');
	const lines = readFileSync(layoutPath, 'utf8').trim().split('\n');
	expect(lines.length).toBeLessThanOrEqual(45);
});
