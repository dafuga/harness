import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { uiPartMount } from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';
import { addReusedPlanModules } from '../src/commands/development-tooling/factory-command/factoryRunUiReusedModules';
import { computeVisualFixtureSha256 } from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';
import { styleFiles } from '../src/commands/development-tooling/factory-command/factoryUiStylesheet';
import {
	approvedCatalogComponents,
	compositionPromptText,
	relativeImportSpecifier
} from '../src/commands/development-tooling/factory-command/uiWiringComposition';
import { taskDetailRules } from '../src/commands/development-tooling/factory-command/uiWiringRunTargetRules';
import { deriveSpecialComponentSlotMaps } from '../src/commands/development-tooling/factory-command/uiWiringSlotMapPages';
import {
	ALLOWED_REVIEWED_HELPER_IMPORTS,
	declared
} from '../src/commands/development-tooling/factory-command/uiWiringSourceScript';

const ROOT = process.cwd();
const HEAD = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
const PLAN_SHA = 'a'.repeat(64);
const DESIGN_SHA = 'b'.repeat(64);

async function assertCompilesAndMounts(opts: {
	svelteSrc: string;
	fromPath: string;
	target: string;
	expectedExport?: string;
	companionCss?: boolean;
}) {
	const compiled = compile(opts.svelteSrc, { filename: opts.fromPath, modernAst: true, css: 'injected' });
	const modules = new Map<string, string>([['/' + opts.fromPath, compiled.js.code]]);
	if (opts.companionCss) {
		modules.set('/' + opts.fromPath.replace(/\.svelte$/, '.css'), 'export {};\n');
	}
	addReusedPlanModules(ROOT, HEAD, modules);
	const code = modules.get('/' + opts.fromPath) ?? '';
	for (const m of code.matchAll(/\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
		const spec = m[1] ?? m[2];
		if (!spec) continue;
		if (spec === 'svelte' || spec.startsWith('svelte/') || spec === '$app/state' || spec === 'svelte-i18n') continue;
		if (spec.endsWith('.types') || spec.endsWith('.types.ts')) continue;
		let key = spec;
		if (spec.startsWith('./') || spec.startsWith('../')) {
			const dir = opts.fromPath.split('/').slice(0, -1).join('/');
			const parts = (dir ? dir + '/' + spec : spec).split('/');
			const norm: string[] = [];
			for (const p of parts) {
				if (p === '.' || p === '') continue;
				if (p === '..') norm.pop();
				else norm.push(p);
			}
			key = '/' + norm.join('/');
		}
		const resolvedKey = modules.has(key)
			? key
			: modules.has(key + '.ts')
				? key + '.ts'
				: modules.has(key + '.js')
					? key + '.js'
					: undefined;
		expect(resolvedKey, `Unresolved import "${spec}" -> "${key}" in ${opts.fromPath}`).toBeDefined();
		if (opts.expectedExport && resolvedKey) {
			const modCode = modules.get(resolvedKey) ?? '';
			expect(
				new RegExp(`\\bexport\\s+(?:async\\s+)?(?:function|const|let|var|class)\\s+${opts.expectedExport}\\b`).test(modCode),
				`${resolvedKey} must export ${opts.expectedExport}`
			).toBe(true);
		}
	}
	const props = { title: 'Test' };
	const vfSha = computeVisualFixtureSha256({
		planSha256: PLAN_SHA,
		designBindingSha256: DESIGN_SHA,
		part: opts.target,
		target: opts.fromPath,
		state: 'populated',
		props
	});
	const mounted = await uiPartMount(
		{
			part: opts.target,
			target: opts.fromPath,
			planSha256: PLAN_SHA,
			state: 'populated',
			visualFixture: {
				planSha256: PLAN_SHA,
				designBindingSha256: DESIGN_SHA,
				visualFixtureSha256: vfSha,
				part: opts.target,
				target: opts.fromPath,
				state: 'populated',
				props
			}
		},
		opts.fromPath,
		opts.svelteSrc,
		false
	);
	expect(mounted.entry).toContain(`import App from "/${opts.fromPath}"`);
}

describe('Prompt & allowlist import sweep (auto-derived from allowlist)', () => {
	it('every reviewed helper entry in ALLOWED_REVIEWED_HELPER_IMPORTS exists on disk, exports each name, passes declared(), and compiles/mounts', async () => {
		const fromPath = 'packages/reports/src/built/pages/HubTasksPage.svelte';
		for (const entry of ALLOWED_REVIEWED_HELPER_IMPORTS) {
			const abs = join(ROOT, entry.repoPath);
			expect(existsSync(abs), `Missing allowlisted helper file: ${entry.repoPath}`).toBe(true);
			const fileText = readFileSync(abs, 'utf8');
			for (const fn of entry.exports) {
				expect(
					new RegExp(`\\bexport\\s+(?:async\\s+)?(?:function|const|let|class)\\s+${fn}\\b`).test(fileText),
					`${entry.repoPath} must export ${fn}`
				).toBe(true);

				for (const spec of [entry.alias, `../../helpers/strings/${entry.alias.split('/').pop()}`]) {
					const svelteSrc = `<script lang="ts">\nimport { ${fn} } from '${spec}';\nlet { title = '' }: { title?: string } = $props();\n</script>\n<main data-part="HubTasksPage"><span>{${fn}(title)}</span></main>\n`;
					const decl = declared(svelteSrc, fromPath, 'HubTasksPage', true, false, true);
					expect(decl.scriptIssues, `declared() failed for ${fn} from ${spec}`).toEqual([]);
					await assertCompilesAndMounts({
						svelteSrc,
						fromPath,
						target: 'HubTasksPage',
						expectedExport: fn
					});
				}
			}
		}
	});

	it('allows shell $app/state, sibling .types, companion .css, and pre-existing ExplorerCaptureGallery (while refusing direct Snippet import in .svelte)', async () => {
		const shellPath = 'packages/reports/src/built/components/HubPagesShell.svelte';
		const shellSrc = [
			'<script lang="ts">',
			"import type { HubPagesShellProps } from './HubPagesShell.types';",
			"import { page } from '$app/state';",
			"import './HubPagesShell.css';",
			"let { title = '' }: { title?: string } = $props();",
			'</script>',
			'<main data-part="HubPagesShell"><span>{title}</span></main>'
		].join('\n');
		const shellDecl = declared(shellSrc, shellPath, 'HubPagesShell', true, true, false);
		expect(shellDecl.scriptIssues).toEqual([]);
		await assertCompilesAndMounts({
			svelteSrc: shellSrc,
			fromPath: shellPath,
			target: 'HubPagesShell',
			companionCss: true
		});
		const badSnippetSrc = shellSrc.replace(
			"import type { HubPagesShellProps } from './HubPagesShell.types';",
			"import type { Snippet } from 'svelte';"
		);
		expect(declared(badSnippetSrc, shellPath, 'HubPagesShell', true, true, false).scriptIssues.length).toBeGreaterThan(0);

		// Pre-existing gallery catalog component resolves from HEAD and passes declared() + mount
		const detailPath = 'packages/reports/src/built/pages/ProjectPageDetail.svelte';
		const gallery = approvedCatalogComponents('ProjectPageDetail').find((c) => c.name === 'ExplorerCaptureGallery');
		expect(gallery).toBeDefined();
		const relSpec = relativeImportSpecifier(detailPath, gallery!.component);
		const gallerySrc = `<script lang="ts">\nimport ExplorerCaptureGallery from '${relSpec}';\nlet { title = '' }: { title?: string } = $props();\n</script>\n<main data-part="ProjectPageDetail"><ExplorerCaptureGallery /></main>\n`;
		expect(declared(gallerySrc, detailPath, 'ProjectPageDetail', true, false, true).scriptIssues).toEqual([]);
		await assertCompilesAndMounts({
			svelteSrc: gallerySrc,
			fromPath: detailPath,
			target: 'ProjectPageDetail'
		});
	});

	it('compositionPromptText emits valid relative specifier for Hub page paths, and prompts/slotMaps never demand banned/missing helpers', () => {
		const hubPagePath = 'packages/reports/src/built/pages/HubHomePage.svelte';
		const prompt = compositionPromptText('HubHomePage', hubPagePath);
		expect(prompt).toContain("import PageHeading from '../components/PageHeading.svelte';");
		expect(prompt).not.toContain('../../packages/reports/src/built/components/PageHeading.svelte');

		// Reminders rule must not tell the builder to call banned toLocaleDateString
		const remRule = taskDetailRules('HubRemindersPage');
		expect(remRule).not.toContain('toLocaleDateString');
		expect(remRule).toContain('timeLabel');

		// ChiefOfStaffWidget slot map must use an allowlisted helper, never non-existent dayLabel
		const allowedNames = new Set(ALLOWED_REVIEWED_HELPER_IMPORTS.flatMap((e) => [...e.exports]));
		const chiefMaps = deriveSpecialComponentSlotMaps('ChiefOfStaffWidget', [], new Set());
		const dateFormatters = chiefMaps
			.flatMap((m) => m.slots)
			.filter((s) => s.kind === 'date' && s.formatter)
			.map((s) => s.formatter!);
		for (const fmt of dateFormatters) {
			expect(allowedNames.has(fmt), `Slot map date formatter "${fmt}" is not in ALLOWED_REVIEWED_HELPER_IMPORTS`).toBe(true);
		}

		// Shared hub-list.css classes exist in the loaded base stylesheet cascade
		const loadedCss = styleFiles(true, true)
			.filter((f) => f.endsWith('.css'))
			.map((f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), 'utf8') : ''))
			.join('\n');
		for (const cls of ['.hub-list', '.hub-list-head', '.hub-list-row', '.hub-list-name', '.hub-list-meta', '.hub-list-empty', '.hub-actions']) {
			expect(loadedCss, `Loaded Hub stylesheet missing ${cls}`).toContain(cls);
		}
	});
});
