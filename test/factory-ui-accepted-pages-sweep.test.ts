import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { compile } from 'svelte/compiler';
import { build as esbuild } from 'esbuild';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { addReusedPlanModules } from '../src/commands/development-tooling/factory-command/factoryRunUiReusedModules';
import { loadAcceptedBuilds } from '../packages/hub/scripts/collect-part-previews';

const ROOT = join(import.meta.dirname, '..');
const BUILDS_DIR = process.env.HARNESS_ACCEPTED_BUILDS_DIR
	? resolve(process.env.HARNESS_ACCEPTED_BUILDS_DIR)
	: join(ROOT, 'output/ember/opus/builds');
const ACCEPTED_DIR = process.env.HARNESS_ACCEPTED_LISTS_DIR
	? resolve(process.env.HARNESS_ACCEPTED_LISTS_DIR)
	: process.env.HARNESS_ACCEPTED_BUILDS_DIR
		? join(dirname(BUILDS_DIR), 'accepted')
		: join(ROOT, 'output/ember/opus/accepted');
const DEPLOY_MD = process.env.HARNESS_ACCEPTED_DEPLOY_MD
	? resolve(process.env.HARNESS_ACCEPTED_DEPLOY_MD)
	: process.env.HARNESS_ACCEPTED_BUILDS_DIR
		? join(dirname(dirname(dirname(BUILDS_DIR))), 'v9-trial/DEPLOY.md')
		: join(ROOT, 'output/v9-trial/DEPLOY.md');
const ACCEPTED_LISTS = [join(ACCEPTED_DIR, 'v13.txt')];
const LEGACY_SHARED_LISTS = [join(ACCEPTED_DIR, 'v11.txt'), join(ACCEPTED_DIR, 'v12.txt')];
const REQUIRE_SWEEP = process.env.HARNESS_REQUIRE_ACCEPTED_SWEEP === '1';
const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'phone', width: 390, height: 844 }
] as const;
const STATES = ['populated', 'empty'] as const;
const STANDALONE_PARTS = new Set(['PageHeading', 'HubPagesShell']);
const ORIGIN = 'https://candidate.invalid';

function collectReceipts(dir: string, out: string[] = []): string[] {
	if (!existsSync(dir)) return out;
	const direct = join(dir, 'run-receipt.json');
	if (existsSync(direct)) out.push(direct);
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.isDirectory() && entry.name.startsWith('resume-')) {
			collectReceipts(join(dir, entry.name), out);
		}
	}
	return out;
}

function extractReceiptPart(receiptPath: string): {
	receipt: Record<string, unknown>;
	partRaw: string;
	partSha: string;
	files: Array<{ path: string; content: string }>;
} | null {
	const receipt = JSON.parse(readFileSync(receiptPath, 'utf8')) as Record<string, unknown>;
	const actions = Array.isArray(receipt.actions)
		? (receipt.actions as Array<{ stepId?: string; request?: { part?: unknown } }>)
		: [];
	const modAct = [...actions]
		.reverse()
		.find((a) => a.stepId === 'run-module-unit-tests' && a.request?.part);
	if (!modAct?.request?.part) return null;
	const partRaw =
		typeof modAct.request.part === 'string'
			? modAct.request.part
			: JSON.stringify(modAct.request.part);
	const partSha = createHash('sha256').update(partRaw).digest('hex');
	const parsedPart = JSON.parse(partRaw) as { files?: Array<{ path: string; content: string }> };
	return { receipt, partRaw, partSha, files: parsedPart.files ?? [] };
}

function resolveAcceptedReceipt(pageDir: string, expectedHash?: string) {
	let rootRunDir = pageDir;
	while (basename(rootRunDir).startsWith('resume-')) rootRunDir = dirname(rootRunDir);
	const candidates = [...new Set([...collectReceipts(pageDir), ...collectReceipts(rootRunDir)])];
	if (expectedHash) {
		for (const receiptPath of candidates) {
			const extracted = extractReceiptPart(receiptPath);
			if (extracted && extracted.partSha.startsWith(expectedHash)) {
				return { receiptPath, ...extracted };
			}
		}
		return null;
	}
	for (const receiptPath of [...candidates].reverse()) {
		const extracted = extractReceiptPart(receiptPath);
		if (extracted) return { receiptPath, ...extracted };
	}
	return null;
}

// Documented real defects in older accepted builds (keyed by exact build id); new checks must produce ZERO unexpected hits.
const KNOWN_LEGACY_PATTERNS: Record<string, RegExp[]> = {
	'Home(014534)': [/--hx-color-accent/, /Example Mac/],
	'Agents(024557)': [/Asymmetric page margins on <ul\.ny-grid>/, /Glued words.*active·/i],
	'Projects(011431)': [/href="\/projects\/:id"/, /Asymmetric page margins on <article\.project-card>/],
	'Vault(013211)': [/Title block touches content below at 390x844 \(gap=8px < 16px\)/]
};

function loadHubThemeCss(): string {
	const sheets = [
		'packages/reports/src/lib/styles/app-tokens.css',
		'packages/desktop/src/lib/styles/workspace-0.css',
		'packages/reports/src/lib/styles/app-theme-light.css',
		'packages/desktop/src/lib/styles/design-0.css',
		'packages/desktop/src/lib/styles/design-1.css',
		'packages/desktop/src/lib/styles/design-2.css'
	];
	return sheets.map((rel) => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel), 'utf8') : '')).join('\n');
}

async function buildSvelteRuntime() {
	const res = await esbuild({
		entryPoints: {
			svelte: 'svelte',
			'svelte-internal-client': 'svelte/internal/client',
			'svelte-internal-disclose-version': 'svelte/internal/disclose-version',
			'svelte-internal-flags-legacy': 'svelte/internal/flags/legacy',
			'svelte-store': 'svelte/store',
			clsx: 'clsx',
			'reports-format-time': join(ROOT, 'packages/reports/src/helpers/strings/formatTime.ts'),
			'reports-humanize': join(ROOT, 'packages/reports/src/helpers/strings/humanize.ts')
		},
		bundle: true,
		splitting: true,
		format: 'esm',
		platform: 'browser',
		conditions: ['browser'],
		write: false,
		outdir: '/rt',
		absWorkingDir: ROOT
	});
	const files = new Map<string, string>();
	for (const out of res.outputFiles) files.set(out.path.slice(out.path.indexOf('/rt/')), out.text);
	files.set(
		'/rt/svelte-i18n.js',
		'export const _={subscribe(fn){fn((k)=>String(k));return()=>{}}};export const locale={subscribe(fn){fn("en");return()=>{}},set(){}};export function addMessages(){}export function init(){}export function getLocaleFromNavigator(){return "en";}'
	);
	const imports = {
		svelte: '/rt/svelte.js',
		'svelte/internal/client': '/rt/svelte-internal-client.js',
		'svelte/internal/disclose-version': '/rt/svelte-internal-disclose-version.js',
		'svelte/internal/flags/legacy': '/rt/svelte-internal-flags-legacy.js',
		'svelte/store': '/rt/svelte-store.js',
		clsx: '/rt/clsx.js',
		'svelte-i18n': '/rt/svelte-i18n.js',
		'$reports/helpers/strings/formatTime': '/rt/reports-format-time.js',
		'$reports/helpers/strings/humanize': '/rt/reports-humanize.js',
		'$reports/built/components/PageHeading.svelte': '/packages/reports/src/built/components/PageHeading.svelte'
	};
	return { files, importsJson: JSON.stringify({ imports }) };
}

function lowerHxTags(src: string): string {
	return src.replace(/<(\/?)hx-([a-z][a-z0-9]*)(?=[\s/>])/g, '<$1$2');
}

function loadReusedModules(commit: string, modules: Map<string, string>) {
	try {
		const list = execFileSync(
			'git',
			[
				'ls-tree',
				'-r',
				'--name-only',
				commit,
				'packages/reports/src/built/components',
				'packages/reports/src/components/explorer-ui/explorer-gallery'
			],
			{ cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
		).trim().split('\n').filter((p) => p.endsWith('.svelte'));
		for (const rel of list) {
			if (modules.has('/' + rel)) continue;
			try {
				const raw = execFileSync('git', ['show', `${commit}:${rel}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
				modules.set('/' + rel, compile(lowerHxTags(raw), { filename: rel, modernAst: true, css: 'injected' }).js.code);
			} catch {}
		}
	} catch {}
}

const SKIP_SWEEP = !REQUIRE_SWEEP && !existsSync(BUILDS_DIR);
if (SKIP_SWEEP) {
	console.warn(
		`[accepted-pages-sweep] SKIPPED: builds dir not found (${BUILDS_DIR}); set HARNESS_ACCEPTED_BUILDS_DIR (and HARNESS_REQUIRE_ACCEPTED_SWEEP=1 in final gate).`
	);
}

describe.skipIf(SKIP_SWEEP)(
	'standing sweep: accepted pages through auditRenderedDomIssues (3 sizes x populated + empty)',
	() => {
		let browser: Browser;
		let runtime: { files: Map<string, string>; importsJson: string };
		const baseCss = loadHubThemeCss();
		const localHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();

		beforeAll(async () => {
			if (!existsSync(BUILDS_DIR)) {
				throw new Error(
					`HARNESS_REQUIRE_ACCEPTED_SWEEP=1 set but builds dir does not exist: ${BUILDS_DIR}`
				);
			}
			runtime = await buildSvelteRuntime();
			const chromium = await loadChromium(ROOT);
			browser = await chromium.launch({ chromiumSandbox: true });
		}, 30_000);

		afterAll(async () => {
			await browser?.close();
		});

		test('sweeps all accepted pages at 1440/768/390 in populated and empty states with zero unexpected hits', async () => {
			for (const listPath of ACCEPTED_LISTS) {
				expect(existsSync(listPath), `Missing accepted list: ${listPath}`).toBe(true);
			}
			const v13Keys = new Set(
				readFileSync(ACCEPTED_LISTS[0], 'utf8')
					.split(/\r?\n/)
					.map((l) => l.trim().split(/\s+/)[0])
					.filter((k) => k && !k.startsWith('#'))
			);
			const accepted = loadAcceptedBuilds(ROOT, BUILDS_DIR, '__no_deploy_md__', ACCEPTED_LISTS);
			const legacyShared = loadAcceptedBuilds(ROOT, BUILDS_DIR, DEPLOY_MD, LEGACY_SHARED_LISTS);
			const pageBuilds = [...accepted.values()].filter(
				(b) => v13Keys.has(b.pageKey) && !STANDALONE_PARTS.has(b.pageKey)
			);
			expect(pageBuilds.length).toBeGreaterThanOrEqual(8);

			const unexpected: string[] = [];
			let checkedPages = 0;
		for (const build of pageBuilds) {
			const label = `${build.pageKey}(${build.runId})`;
			const resolved = resolveAcceptedReceipt(build.pageDir, build.commit);
			if (!resolved) {
				unexpected.push(
					`${label} Missing accepted bundle${build.commit ? ` for hash ${build.commit}` : ''} under ${build.pageDir}`
				);
				continue;
			}
			const { receipt, receiptPath, files } = resolved;
			const wiringPath = existsSync(join(dirname(receiptPath), 'ui-wiring.json'))
				? join(dirname(receiptPath), 'ui-wiring.json')
				: join(build.pageDir, 'ui-wiring.json');
			if (!existsSync(wiringPath)) {
				unexpected.push(`${label} Missing ui-wiring.json for ${receiptPath}`);
				continue;
			}
			const pageFile =
				files.find((f) => f.path.includes('/pages/') && f.path.endsWith('.svelte')) ??
				files.find((f) => /Page\.svelte$/.test(f.path)) ??
				files.find((f) => f.path.endsWith('.svelte'));
			if (!pageFile) continue;
			const isPage = pageFile.path.includes('/pages/') || /Page\.svelte$/.test(pageFile.path);

			const partName = pageFile.path.split('/').pop()!.replace(/\.svelte$/, '');
			const modules = new Map<string, string>(runtime.files);
			for (const f of files) {
				if (!f.path.endsWith('.svelte')) continue;
				try {
					modules.set('/' + f.path, compile(f.content, { filename: f.path, modernAst: true, css: 'injected' }).js.code);
				} catch {}
			}
			const reused = Array.isArray(receipt.reusedComponents)
				? (receipt.reusedComponents as Array<{ commit?: string }>)
				: [];
			const planCommit = reused[0]?.commit;
			if (planCommit) {
				loadReusedModules(planCommit, modules);
				addReusedPlanModules(ROOT, planCommit, modules);
			}
			loadReusedModules(localHead, modules);
			addReusedPlanModules(ROOT, localHead, modules);
			const phRel = 'packages/reports/src/built/components/PageHeading.svelte';
			if (!modules.has('/' + phRel)) {
				const phBuild = accepted.get('PageHeading') ?? legacyShared.get('PageHeading');
				if (phBuild && existsSync(join(phBuild.pageDir, 'run-receipt.json'))) {
					const phR = JSON.parse(readFileSync(join(phBuild.pageDir, 'run-receipt.json'), 'utf8'));
					const phAct = [...(phR.actions ?? [])].reverse().find((a: { stepId?: string; request?: { part?: string } }) => a.stepId === 'run-module-unit-tests' && a.request?.part);
					const phPart = phAct ? (typeof phAct.request.part === 'string' ? JSON.parse(phAct.request.part) : phAct.request.part) : null;
					const phSrc = (phPart?.files ?? []).find((f: { path: string; content: string }) => f.path === phRel)?.content;
					if (phSrc) modules.set('/' + phRel, compile(phSrc, { filename: phRel, modernAst: true, css: 'injected' }).js.code);
				}
			}

			const wiring = JSON.parse(readFileSync(wiringPath, 'utf8'));
			const allowed = KNOWN_LEGACY_PATTERNS[label] ?? [];
			const pageHits: string[] = [];

			for (const stateName of STATES) {
				const st = (wiring.states ?? []).find((s: { name?: string }) => s.name === stateName);
				if (!st || st.notApplicable) continue;
				const fp = st.fixtureProps ?? {};
				const props = fp[pageFile.path] ?? Object.values(fp)[0] ?? {};
				for (const vp of VIEWPORTS) {
					const gutterLeft = vp.width === 768 ? 72 : 0;
					const padX = vp.width === 390 ? 16 : 24;
					const reqModules = new Map(modules);
					reqModules.set('/mount.js', `import { mount } from "svelte"; import App from "/${pageFile.path}";
const raw = ${JSON.stringify(props)};
const props = new Proxy(raw, { get(t, k) { return k in t ? t[k] : () => {}; } });
mount(App, { target: document.querySelector("[data-page-slot]"), props });`);
					reqModules.set('/', `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><style>${baseCss}
html,body{margin:0;padding:0;background:var(--hx-color-background,#f2efe3);color:var(--hx-color-text,#0d1a26);font-family:var(--hx-font-family-body,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif)}
[data-page-slot]{box-sizing:border-box;width:100%;padding:24px ${padX}px 32px ${gutterLeft + padX}px}
</style><script type="importmap">${runtime.importsJson}</script></head><body><div data-page-slot></div><script type="module" src="/mount.js"></script></body></html>`);

					const ctx = await browser.newContext({ offline: true, viewport: { width: vp.width, height: vp.height } });
					await ctx.route('**/*', (route) => {
						const u = new URL(route.request().url());
						if (u.origin !== ORIGIN) return route.abort();
						const previewMatch =
							/^\/part-previews\/((?:[a-f0-9]{12}-(?:thumb|full)|sample-[a-z0-9-]+)\.webp)$/.exec(
								u.pathname
							);
						if (previewMatch) {
							const assetPath = join(ROOT, 'packages/hub/static/part-previews', previewMatch[1]);
							if (existsSync(assetPath)) {
								return route.fulfill({ contentType: 'image/webp', body: readFileSync(assetPath) });
							}
						}
						const body =
							reqModules.get(u.pathname) ??
							reqModules.get(u.pathname + '.ts') ??
							reqModules.get(u.pathname + '.js');
						return body !== undefined
							? route.fulfill({ contentType: u.pathname === '/' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8', body })
							: route.abort();
					});
					const page = await ctx.newPage();
					try {
						await page.goto(ORIGIN + '/', { waitUntil: 'load' });
						await page.waitForTimeout(80);
						const snap = await collectRenderedDomSnapshot(page, partName, false);
						for (const issue of auditRenderedDomIssues(snap, { expectedSections: [], componentKind: isPage ? 'page' : 'card', state: stateName })) {
							const entry = `[${stateName}/${vp.name}] ${issue}`;
							pageHits.push(entry);
							if (!allowed.some((re) => re.test(issue))) unexpected.push(`${label} ${entry}`);
						}
					} finally {
						await ctx.close();
					}
				}
			}
			checkedPages += 1;
			console.log(`SWEEP ${label}: ${pageHits.length} hit(s)`);
		}
		expect(checkedPages).toBeGreaterThanOrEqual(8);
		expect(unexpected).toEqual([]);
	}, 180_000);
});
