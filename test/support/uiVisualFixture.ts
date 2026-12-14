import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { createRawSnippet } from 'svelte';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { vi } from 'vitest';
import type { TemporaryRepo } from './temporary.types';
import { syntheticPng } from './syntheticPng';
import { runUiPartTester } from '../../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import { UI_RUNTIME_PACKAGES } from '../../src/commands/development-tooling/factory-command/factoryRunUiRuntime';

export const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const props = Object.freeze({
	rows: ['Synthetic invoice'],
	footer: { snippetText: '</span><img src=x onerror="boom()"> & linked' }
});
const content = `<script lang="ts">import type {Snippet} from 'svelte';
let {rows=[],footer}:{rows:string[],footer?:Snippet}=$props();</script>
<section data-part="panel">{rows.join(',') || 'No invoices'}{@render footer?.()}</section>`;

// Only execute the fixed synthetic component and harness mount module. No browser or user source.
function syntheticRender(component: string, entry: string) {
	const source = compile(component, { generate: 'server' }).js.code;
	const $ = createRequire(import.meta.url)('svelte/internal/server');
	const App = runInNewContext(
		source.replace(/^import .*?;/, '').replace('export default function', '(function') + ')',
		{ $ }
	);
	let html = '';
	const mount = (_: unknown, options: { props?: object }) => {
		html = render(App, { props: options.props }).body;
	};
	runInNewContext(
		entry.replace(/import [^;]+;/g, ''),
		{ App, mount, createRawSnippet, document: { body: {} }, window: {} },
		{ timeout: 500 }
	);
	return html;
}

function view(html: string, width: number) {
	const node = {
		tagName: 'SECTION',
		className: '',
		getAttribute: () => 'panel',
		closest: () => null,
		scrollIntoView: () => {},
		checkVisibility: () => true,
		getBoundingClientRect: () => ({
			width: 200,
			height: 45,
			left: 0,
			right: 200,
			top: 0,
			bottom: 45
		}),
		ownerDocument: {
			body: { hasAttribute: () => false },
			defaultView: {
				innerWidth: width,
				innerHeight: 844,
				scrollTo: () => {},
				document: { documentElement: { scrollWidth: width, scrollHeight: 844 } }
			}
		},
		innerText: html.replace(/<[^>]*>/g, '').trim(),
		querySelector: () => (html.includes('<button') ? {} : null),
		querySelectorAll: () => []
	};
	return node;
}

function fakeBrowser(component: string, wrongHeight: boolean) {
	const modules = new Map<string, string>();
	let viewport = { width: 0, height: 0 };
	const html: string[] = [];
	const sizes: number[][] = [];
	const page = {
		on: () => {},
		off: () => {},
		setViewportSize: async (size: typeof viewport) => {
			viewport = size;
			sizes.push([size.width, size.height]);
		},
		goto: async () => {
			html.push(syntheticRender(component, modules.get('/mount.js')!));
		},
		locator: () => ({
			evaluateAll: async (fn: (nodes: unknown[], part: string) => unknown, part: string) =>
				fn([view(html.at(-1)!, viewport.width)], part)
		}),
		evaluate: async (_fn: unknown, arg?: unknown) => {
			if (arg && typeof arg === 'object' && 'partName' in arg) {
				return {
					isShell: false,
					viewport,
					rootText: (html.at(-1) ?? '').replace(/<[^>]*>/g, '').trim(),
					rootRect: { left: 0, top: 0, right: viewport.width, bottom: 45, width: viewport.width, height: 45 },
					firstContentTop: 0,
					h1s: [],
					headings: [],
					cards: [],
					looseIconsOrButtons: 0,
					clippedTexts: [],
					countLabels: [],
					visibleItemCount: 1,
					sectionTexts: []
				};
			}
			return [];
		},
		screenshot: async () => syntheticPng(viewport.width, wrongHeight ? 844 : viewport.height)
	};
	const context = {
		route: async (_: string, handle: (route: unknown) => Promise<unknown>) => {
			for (const path of ['/mount.js', '/src/Checkout.svelte', '/'])
				await handle({
					request: () => ({ url: () => 'https://candidate.invalid' + path }),
					fulfill: ({ body }: { body: string }) => modules.set(path, body)
				});
		},
		newPage: async () => page,
		close: async () => {}
	};
	const launch = vi.fn(async () => ({ newContext: async () => context, close: async () => {} }));
	return { launch, modules, html, sizes };
}

export function setup(
	{ root, git }: TemporaryRepo,
	load: ReturnType<typeof vi.fn>,
	component = content,
	wrongHeight = false
) {
	const target = 'src/Checkout.svelte';
	const planSha256 = 'b'.repeat(64);
	const part = 'panel';
	mkdirSync(join(root, 'src'));
	writeFileSync(join(root, target), component);
	git('add', target);
	git('commit', '-qm', 'pin');
	const planCommit = git('rev-parse', 'HEAD');
	const row = {
		target,
		path: target,
		planSha256,
		part,
		content: 'Inspect checkout',
		componentName: 'Checkout',
		sharedDependencies: []
	};
	const code = JSON.stringify({ files: [{ path: target, content: component }] });
	const request = {
		item: 'synthetic',
		planSha256,
		planCommit,
		part,
		target,
		'prepared-targets': [row],
		'judge-rows': [{ ...row, status: 'pending-review' }],
		'ui-part-code': code,
		'module-test-result': { ok: true, passed: true, codeSha256: digest(code) }
	};
	const browser = fakeBrowser(component, wrongHeight);
	load.mockResolvedValue(browser);
	vi.stubGlobal('Bun', {
		build: async () => ({
			success: true,
			outputs: UI_RUNTIME_PACKAGES.map((_, i) => ({
				path: './lib' + i + '.js',
				text: async () => 'export {}'
			}))
		})
	});
	const out = join(root, 'out');
	const fixture = Object.freeze({
		visualFixtureSha256: 'c'.repeat(64),
		designBindingSha256: 'd'.repeat(64)
	});
	const run = (extra: Record<string, unknown> = { visualFixture: fixture }) =>
		runUiPartTester(root, { ...request, ...extra }, out);
	return { ...browser, run, fixture, request, code, root, out, target, component };
}
