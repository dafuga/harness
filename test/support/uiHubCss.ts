import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { TemporaryRepo } from './temporary.types';
import { syntheticPng } from './syntheticPng';

export const desk = 'packages/desktop/src/lib/styles/';
export const reports = 'packages/reports/src/lib/styles/';
export const hub = 'packages/hub/src/';
export const shared = 'packages/reports/src/components/projects-sessions/hub-home/';
export const layout = hub + 'routes/+layout.svelte';
export const planPath = 'plans/plan.json';
const script = (imports: string[]) =>
	'<script lang="ts">' +
	imports.map((s) => "import '" + s + "';").join('\n') +
	"throw Error('NEVER EXECUTE');</script>";
const hash = (code: string) => createHash('sha256').update(code).digest('hex');
export function put(root: string, path: string, source: string) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), source);
}
export function sources(root: string) {
	put(
		root,
		layout,
		script([
			'$desktop/lib/styles/workspace.css',
			'$desktop/lib/styles/design.css',
			'../lib/styles/hub.css',
			'../lib/styles/hub-list.css'
		])
	);
	put(root, desk + 'workspace.css', "@import url('./workspace-0.css');");
	put(
		root,
		desk + 'workspace-0.css',
		`@import url('../../../../reports/src/lib/styles/app-tokens.css');
@import url('../../../../reports/src/lib/styles/app-theme-light.css');
:root {font-family:var(--hx-font-family-body); background:var(--hx-color-background);color:var(--hx-color-text)}
body {margin:0}`
	);
	put(
		root,
		reports + 'app-tokens.css',
		':root {--hx-color-background:#0d1a26;--hx-color-text:#f2f5fa;--hx-font-family-body:Inter,system-ui,sans-serif;}'
	);
	put(
		root,
		reports + 'app-theme-light.css',
		":root[data-theme='light']{--hx-color-background:#f2efe3;--hx-color-text:#0d1a26;color-scheme:light;}"
	);
	put(root, desk + 'design.css', "@import './design-0.css';");
	put(root, desk + 'design-0.css', '.from-design{display:flex}');
	put(root, hub + 'lib/styles/hub.css', '.from-hub{display:grid}');
	put(root, hub + 'lib/styles/hub-list.css', '.from-list{display:flex}');
	put(root, reports + 'base.css', '.other-app{color:red}');
	featureSources(root);
}
function featureSources(root: string) {
	put(
		root,
		hub + 'components/projects-sessions/HubHome.svelte',
		script(['$reports/lib/styles/home-scheme.css', '$reports/lib/styles/hub-home/index.css'])
	);
	put(
		root,
		shared + 'HubPagesShell.svelte',
		script([
			'$reports/lib/styles/hub-home/personal-shell.css',
			'$reports/lib/styles/hub-home/personal-shell-scope.css',
			'$reports/lib/styles/hub-home/personal-shell-responsive.css'
		])
	);
	put(root, reports + 'home-scheme.css', '.home-scheme{--home-accent:var(--hx-color-primary)}');
	put(root, reports + 'hub-home/index.css', "@import './base.css';");
	put(root, reports + 'hub-home/base.css', '.hh-home{font:inherit}');
	for (const suffix of ['', '-scope', '-responsive'])
		put(
			root,
			reports + 'hub-home/personal-shell' + suffix + '.css',
			'.hs-test' + suffix + '{display:grid}'
		);
}
export function pin({ git }: TemporaryRepo) {
	git('add', '--', 'packages', 'plans');
	git('commit', '-qm', 'pin');
	return git('rev-parse', 'HEAD');
}
export function setup(repo: TemporaryRepo, paths = [hub + 'Checkout.svelte']) {
	sources(repo.root);
	const sections = paths.map((path, i) => ({
		path,
		id: 'part' + i,
		componentName: path.split('/').pop()!.split('.')[0]
	}));
	const plan = JSON.stringify({
		name: 'Demo',
		item: 'sample',
		schemaVersion: 1,
		sections,
		shared: []
	});
	put(repo.root, planPath, plan);
	const planCommit = pin(repo),
		planSha256 = hash(plan);
	const rows = sections.map(({ path, id: part, componentName }) => ({
		path,
		part,
		target: path,
		componentName,
		content: 'instructions',
		sharedDependencies: [],
		planSha256
	}));
	const files = rows.map(({ path, part }) => ({
		path,
		content: '<section data-part="' + part + '">Example</section>'
	}));
	const code = JSON.stringify({ files });
	return {
		...rows[0],
		planCommit,
		planPath,
		uiTheme: 'light',
		'prepared-targets': rows,
		'ui-part-code': code,
		'judge-rows': rows.map((r) => ({ ...r, status: 'pending-review' })),
		'module-test-result': { ok: true, passed: true, codeSha256: hash(code) }
	};
}

export function browser(html: string[]) {
	let width = 0;
	let height = 0;
	const page = {
		on: () => {},
		off: () => {},
		viewportSize: () => ({ width, height }),
		setViewportSize: (s: { width: number; height: number }) => {
			height = s.height;
			width = s.width;
		},
		goto: () => {},
		screenshot: () => syntheticPng(width, height),
		locator: () => ({
			evaluateAll: (_fn: unknown, part: string) => [
				{ part, visible: true, meaningful: true, fits: true }
			]
		}),
		evaluate: async (_fn: unknown, arg?: unknown) => {
			if (arg && typeof arg === 'object' && 'partName' in arg) {
				const partName = String((arg as { partName?: string }).partName ?? '');
				const isPage = /Page$/.test(partName) || /^(?:Home|Tasks|Vault)$/.test(partName);
				return {
					isShell: Boolean((arg as { shell?: boolean }).shell),
					viewport: { width: width || 1440, height: height || 900 },
					rootText: 'Example',
					rootRect: { left: 0, top: 0, right: width || 1440, bottom: 80, width: width || 1440, height: 80 },
					firstContentTop: 0,
					h1s: isPage ? [{ text: 'Example', left: 0, top: 0, width: 120, height: 28 }] : [],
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
		}
	};
	const context = {
		close: () => {},
		newPage: async () => page,
		route: async (_: string, handle: (route: unknown) => Promise<unknown>) =>
			handle({
				request: () => ({ url: () => 'https://candidate.invalid/' }),
				fulfill: ({ body }: { body: string }) => html.push(body)
			})
	};
	return {
		launch: async () => ({
			newContext: async (options: { offline: boolean; serviceWorkers: string }) => {
				if (!options.offline || options.serviceWorkers !== 'block') throw Error('offline required');
				return context;
			},
			close: () => {}
		})
	};
}
