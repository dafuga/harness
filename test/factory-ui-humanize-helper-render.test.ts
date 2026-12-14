import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build as esbuild } from 'esbuild';
import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { addReusedPlanModules } from '../src/commands/development-tooling/factory-command/factoryRunUiReusedModules';
import { renderPartStates } from '../src/commands/development-tooling/factory-command/factoryRunUiRender';

const REPO_ROOT = join(import.meta.dirname, '..');

async function buildSvelteImportMap(modules: Map<string, string>, workDir: string): Promise<string> {
	const req = createRequire(import.meta.url);
	const svelteDir = dirname(req.resolve('svelte/package.json'));
	const outDir = join(workDir, 'svelte-runtime');
	const res = await esbuild({
		entryPoints: {
			lib0: join(svelteDir, 'src/index-client.js'),
			lib1: req.resolve('svelte/internal/client'),
			lib2: req.resolve('svelte/internal/disclose-version')
		},
		bundle: true,
		splitting: true,
		format: 'esm',
		platform: 'browser',
		outdir: outDir,
		write: false
	});
	for (const f of res.outputFiles) {
		const rel = '/' + f.path.slice(outDir.length).replace(/^\/+/, '');
		modules.set(rel, f.text);
	}
	return JSON.stringify({
		imports: {
			svelte: '/lib0.js',
			'svelte/internal/client': '/lib1.js',
			'svelte/internal/disclose-version': '/lib2.js'
		}
	});
}

describe('command-mandated shared helper resolution in UI part render (humanize.statusLabel)', () => {
	it('bundles and renders a component importing statusLabel from $reports/helpers/strings/humanize even when planCommit predates statusLabel', async () => {
		const fixtureRepo = mkdtempSync(join(tmpdir(), 'humanize-helper-repo-'));
		try {
			const helperRel = 'packages/reports/src/helpers/strings/humanize.ts';
			mkdirSync(join(fixtureRepo, 'packages/reports/src/helpers/strings'), { recursive: true });
			// Old planCommit only exported humanize (no statusLabel), matching pin a1e185c334
			writeFileSync(
				join(fixtureRepo, helperRel),
				'export function humanize(v: string) { return v; }\n',
				'utf8'
			);
			execFileSync('git', ['init', '-q'], { cwd: fixtureRepo });
			execFileSync('git', ['config', 'user.email', 'test@example.invalid'], { cwd: fixtureRepo });
			execFileSync('git', ['config', 'user.name', 'Test'], { cwd: fixtureRepo });
			execFileSync('git', ['add', helperRel], { cwd: fixtureRepo });
			execFileSync('git', ['commit', '-q', '-m', 'old pin without statusLabel'], { cwd: fixtureRepo });
			const oldPlanCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fixtureRepo, encoding: 'utf8' }).trim();

			// Current checkout (MB2 command checkout) exports both humanize and statusLabel
			writeFileSync(
				join(fixtureRepo, helperRel),
				[
					'export function humanize(v: string) { return v; }',
					'export function statusLabel(v: string) {',
					'  const s = v.replace(/_/g, " ").trim();',
					'  return s ? s[0].toUpperCase() + s.slice(1) : "";',
					'}'
				].join('\n') + '\n',
				'utf8'
			);

			const target = 'packages/reports/src/built/pages/DemoStatusPage.svelte';
			const source = `<script lang="ts">
import { statusLabel } from '$reports/helpers/strings/humanize';
let { status = 'in_progress' }: { status?: string } = $props();
</script>
<main data-part="DemoStatusPage" style="padding:0;margin:0">
  <h1 style="margin:0 0 24px">Status Demo</h1>
  <p class="badge">{statusLabel(status)}</p>
</main>`;
			const compiled = compile(source, { filename: target, generate: 'client', css: 'injected', runes: true });
			const modules = new Map<string, string>([['/' + target, compiled.js.code]]);
			addReusedPlanModules(fixtureRepo, oldPlanCommit, modules);

			const humanizeCode = modules.get('/packages/reports/src/helpers/strings/humanize');
			expect(humanizeCode).toBeDefined();
			expect(humanizeCode).toContain('export function statusLabel');

			const importMap = await buildSvelteImportMap(modules, fixtureRepo);
			modules.set(
				'/',
				`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0}</style><script type="importmap">${importMap}</script></head><body><script type="module" src="/mount.js"></script></body></html>`
			);
			const entry = `import { mount } from "svelte"; import App from "/${target}"; mount(App, { target: document.body, props: { status: "in_progress" } });`;
			const results = await renderPartStates(
				REPO_ROOT,
				modules,
				'DemoStatusPage',
				[{ state: 'populated', mounted: { fixture: true, allowEmpty: false, entry } }]
			);
			expect(results).toHaveLength(1);
			expect(results[0].shots).toHaveLength(3);
		} finally {
			rmSync(fixtureRepo, { recursive: true, force: true });
		}
	});
});
