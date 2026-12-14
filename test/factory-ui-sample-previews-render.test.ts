import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { compile } from 'svelte/compiler';
import { build as esbuild } from 'esbuild';
import { renderPartStates } from '../src/commands/development-tooling/factory-command/factoryRunUiRender';

const ROOT = join(import.meta.dirname, '..');
const CSP =
	"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'";

function loadHubThemeCss(): string {
	const sheets = [
		'packages/reports/src/lib/styles/app-tokens.css',
		'packages/reports/src/lib/styles/app-theme-light.css',
		'packages/desktop/src/lib/styles/design-0.css',
		'packages/desktop/src/lib/styles/design-1.css',
		'packages/desktop/src/lib/styles/design-2.css'
	];
	return sheets.map((rel) => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel), 'utf8') : '')).join('\n');
}

async function buildRuntimeModules() {
	const res = await esbuild({
		entryPoints: {
			svelte: 'svelte',
			'svelte-internal-client': 'svelte/internal/client',
			'svelte-internal-disclose-version': 'svelte/internal/disclose-version',
			'svelte-internal-flags-legacy': 'svelte/internal/flags/legacy',
			'svelte-store': 'svelte/store',
			clsx: 'clsx'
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
	files.set('/rt/svelte-i18n.js', 'export const _={subscribe(fn){fn((k)=>String(k));return()=>{}}};');
	const imports = {
		svelte: '/rt/svelte.js',
		'svelte/internal/client': '/rt/svelte-internal-client.js',
		'svelte/internal/disclose-version': '/rt/svelte-internal-disclose-version.js',
		'svelte/internal/flags/legacy': '/rt/svelte-internal-flags-legacy.js',
		'svelte/store': '/rt/svelte-store.js',
		clsx: '/rt/clsx.js',
		'svelte-i18n': '/rt/svelte-i18n.js'
	};
	return { files, importsJson: JSON.stringify({ imports }) };
}

function pageHtml(baseCss: string, importsJson: string, extraBody = ''): string {
	return `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><link rel="icon" href="data:,"><style data-hub-theme>${baseCss}</style><style>html,body{margin:0;padding:0;background:var(--hx-color-background,#f2efe3);color:var(--hx-color-text,#0d1a26);font-family:var(--hx-font-family-body,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif)}[data-page-slot]{box-sizing:border-box;width:100%;padding:24px}</style><script type="importmap">${importsJson}</script></head><body><div data-page-slot>${extraBody}</div><script type="module" src="/mount.js"></script></body></html>`;
}

test('renderPartStates serves /part-previews/sample-*.webp at 3 sizes with naturalWidth > 0 and rejects missing/external URLs', async () => {
	const baseCss = loadHubThemeCss();
	const { files: rtFiles, importsJson } = await buildRuntimeModules();

	// 1. Good case: valid sample-page-thumb.webp loads with naturalWidth > 0 at desktop, tablet, phone
	const goodModules = new Map(rtFiles);
	goodModules.set(
		'/',
		pageHtml(
			baseCss,
			importsJson,
			`<main data-part="SamplePreviewPage" style="width:100%"><h1 style="margin:0 0 24px">Pages</h1><article style="background:var(--hx-color-surface,#fff);border:1px solid var(--hx-color-border,#ccc);border-radius:12px;padding:16px"><img src="/part-previews/sample-page-thumb.webp" alt="Home preview" style="display:block;width:240px;height:180px;object-fit:cover" /><h2>Home</h2></article></main>`
		)
	);
	const goodEntry = `const img = document.querySelector('img'); if (!img) throw new Error('missing img'); img.addEventListener('error', () => { throw new Error('img load error'); });`;
	const goodRes = await renderPartStates(ROOT, goodModules, 'SamplePreviewPage', [
		{ state: 'populated', mounted: { fixture: true, entry: goodEntry } }
	]);
	expect(goodRes).toHaveLength(1);
	expect(goodRes[0].shots).toHaveLength(3);
	for (const shot of goodRes[0].shots) expect(shot.bytes.length).toBeGreaterThan(1000);

	// 2. Bad case: missing /part-previews/sample-does-not-exist.webp MUST fail
	const badMissingModules = new Map(rtFiles);
	badMissingModules.set(
		'/',
		pageHtml(
			baseCss,
			importsJson,
			`<main data-part="SamplePreviewCheck"><h1 style="margin:0 0 24px">Pages</h1><img src="/part-previews/sample-does-not-exist.webp" alt="Missing" style="width:240px;height:180px" /></main>`
		)
	);
	await expect(
		renderPartStates(ROOT, badMissingModules, 'SamplePreviewCheck', [
			{ state: 'populated', mounted: { fixture: true, entry: '' } }
		])
	).rejects.toThrow(/Render or resource error|Broken image|request@/);

	// 3. Bad case: external URL MUST stay blocked
	const badExtModules = new Map(rtFiles);
	badExtModules.set(
		'/',
		pageHtml(
			baseCss,
			importsJson,
			`<main data-part="SamplePreviewCheck"><h1 style="margin:0 0 24px">Pages</h1><img src="https://example.com/evil.webp" alt="External" style="width:240px;height:180px" /></main>`
		)
	);
	await expect(
		renderPartStates(ROOT, badExtModules, 'SamplePreviewCheck', [
			{ state: 'populated', mounted: { fixture: true, entry: '' } }
		])
	).rejects.toThrow(/Render or resource error|Broken image|console@|request@/);
}, 60_000);

test('replays stored rounds of 031651/ProjectPages and 031931/ProjectComponents with zero broken sample images', async () => {
	const cases = [
		{ dir: join(ROOT, 'output/ember/opus/builds/031651/ProjectPages'), part: 'ProjectPages' },
		{ dir: join(ROOT, 'output/ember/opus/builds/031931/ProjectComponents'), part: 'ProjectComponents' }
	];
	if (!cases.every((c) => existsSync(join(c.dir, 'run-receipt.json')))) return;

	const baseCss = loadHubThemeCss();
	const { files: rtFiles, importsJson } = await buildRuntimeModules();
	const phRel = 'packages/reports/src/built/components/PageHeading.svelte';
	const phReceipt = join(ROOT, 'output/ember/opus/builds/003118/PageHeading/run-receipt.json');
	let phCompiled: string | undefined;
	if (existsSync(phReceipt)) {
		const phR = JSON.parse(readFileSync(phReceipt, 'utf8'));
		const phAct = [...(phR.actions ?? [])].reverse().find((a: { stepId?: string; request?: { part?: string } }) => a.stepId === 'run-module-unit-tests' && a.request?.part);
		const phPart = phAct ? (typeof phAct.request.part === 'string' ? JSON.parse(phAct.request.part) : phAct.request.part) : null;
		const phSrc = (phPart?.files ?? []).find((f: { path: string; content: string }) => f.path === phRel)?.content;
		if (phSrc) phCompiled = compile(phSrc, { filename: phRel, modernAst: true, css: 'injected' }).js.code;
	}

	for (const { dir, part } of cases) {
		const receipt = JSON.parse(readFileSync(join(dir, 'run-receipt.json'), 'utf8'));
		const wiring = JSON.parse(readFileSync(join(dir, 'ui-wiring.json'), 'utf8'));
		const act = [...(receipt.actions ?? [])]
			.reverse()
			.find((a: { stepId?: string; request?: { part?: string } }) => a.stepId === 'run-module-unit-tests' && a.request?.part);
		expect(act).toBeTruthy();
		const parsedPart = typeof act.request.part === 'string' ? JSON.parse(act.request.part) : act.request.part;
		const files: Array<{ path: string; content: string }> = parsedPart.files ?? [];
		const pageFile = files.find((f) => f.path.endsWith('.svelte'))!;
		expect(pageFile).toBeTruthy();

		const pop = (wiring.states ?? []).find((s: { name?: string }) => s.name === 'populated');
		const fp = pop?.fixtureProps ?? {};
		const props = fp[pageFile.path] ?? Object.values(fp)[0] ?? {};

		const modules = new Map(rtFiles);
		if (phCompiled) modules.set('/' + phRel, phCompiled);
		for (const f of files) {
			if (!f.path.endsWith('.svelte')) continue;
			modules.set('/' + f.path, compile(f.content, { filename: f.path, modernAst: true, css: 'injected' }).js.code);
		}
		modules.set('/', pageHtml(baseCss, importsJson));
		const mountEntry = `import { mount } from 'svelte'; import App from '/${pageFile.path}';
const raw = ${JSON.stringify(props)};
const props = new Proxy(raw, { get(t, k) { return k in t ? t[k] : () => {}; } });
mount(App, { target: document.querySelector('[data-page-slot]'), props });`;

		const res = await renderPartStates(ROOT, modules, part, [
			{ state: 'populated', mounted: { fixture: true, entry: mountEntry } }
		]);
		expect(res).toHaveLength(1);
		expect(res[0].shots).toHaveLength(3);
		for (const shot of res[0].shots) expect(shot.bytes.length).toBeGreaterThan(1000);
	}
}, 60_000);
