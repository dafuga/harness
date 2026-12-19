import {
	VIEWPORT_SIZES,
	toDataUri
} from '../../src/commands/development-tooling/factory-command/uiWiringViews';
import { runFactory } from '../../src/commands/development-tooling/factory-command/factoryRunRunner';
import { hostOutsideAdapter } from '../../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { TemporaryRepo } from './temporary.types';
import { PNG } from 'pngjs';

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

function pageImage(width: number, height: number, wrong = false) {
	const image = new PNG({ width, height });
	image.data.fill(255);
	for (let y = 60; y < 160; y++)
		for (let x = 50; x < 250; x++)
			image.data.writeUInt32BE(wrong ? 0xcc1111ff : 0x225588ff, (y * width + x) * 4);
	return PNG.sync.write(image);
}

export function browser(html: string[], wrongWidth = 0) {
	let height = 0;
	let width = 0;
	const page = {
		on: () => {},
		setViewportSize: (s: { width: number; height: number }) => {
			height = s.height;
			width = s.width;
		},
		goto: () => {},
		screenshot: () => pageImage(width, height, width === wrongWidth),
		locator: () => ({
			boundingBox: async () => ({ x: 20, y: 40, width: width - 20, height: height - 40 }),
			evaluateAll: (_fn: unknown, part: string) => [
				{ part, visible: true, meaningful: true, fits: true }
			]
		})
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

export const pageViews = Object.entries(VIEWPORT_SIZES).map(([viewport, { width, height }]) => ({
	id: 'page-' + viewport,
	viewport,
	width,
	height,
	title: viewport,
	scope: 'page',
	callouts: [],
	imageDataUri: toDataUri(pageImage(width, height))
}));
export async function eyeStep(
	repo: TemporaryRepo,
	inputs: Record<string, unknown>,
	modelCaller: () => Promise<never>
) {
	const name = 'UIBuildFactory',
		id = 'test-part-and-eye-review';
	const spec = JSON.parse(readFileSync('designs/factories/UIBuildFactory/factory.json', 'utf8'));
	const planPath = join(repo.root, 'factory.json'),
		outDir = join(repo.root, 'review');
	writeFileSync(planPath, JSON.stringify({ ...spec, flows: [{ name: 'review', steps: [id] }] }));
	const result = await runFactory(name, {
		outDir,
		planPath,
		inputs,
		modelCaller,
		outsideAdapter: hostOutsideAdapter(repo.root, outDir)
	});
	return result.steps.find((step) => step.stepId === id);
}
