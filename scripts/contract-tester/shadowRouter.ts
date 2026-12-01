import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createBrowserRowHost, type BrowserRowHost } from './browserRowHost';
import { adaptBrowserRow } from './browserRowSpecs';
import { detectLaneFault } from './laneFaults';
import { checkPlainNodeRenderRow, createSsrHost, type SsrHost } from './nodeRenderCheck';
import type { LockedRow, LockedTaskDoc, ModuleShadowSummary, RowShadowResult } from './shadowTypes';
import { isTypeOnlyModule, proveTypeOnlyRow } from './typeCompileProof';

function loadUnitSources(repoRoot: string, unitId: string): { kind: string; sources: string[] } {
	const unitPath = join(repoRoot, 'specification/units', `${unitId}.json`);
	if (!existsSync(unitPath)) return { kind: 'unknown', sources: [] };
	const unit = JSON.parse(readFileSync(unitPath, 'utf8'));
	const files: string[] = Array.isArray(unit.owns?.source) ? unit.owns.source : [];
	return { kind: String(unit.kind ?? 'unknown'), sources: files.map((f) => resolve(repoRoot, f)) };
}

function pickSvelteSource(sources: string[]): string | undefined {
	return (
		sources.find((f) => f.endsWith('.svelte') && !f.endsWith('/components/Select.svelte')) ??
		sources.find((f) => f.endsWith('.svelte'))
	);
}

function parseLockedRows(doc: LockedTaskDoc): LockedRow[] {
	const start = doc.instructions.indexOf('{');
	if (start === -1) return [];
	const spec = JSON.parse(doc.instructions.slice(start));
	return Array.isArray(spec.exampleTests) ? spec.exampleTests : [];
}

async function evaluateRow(
	unitId: string,
	row: LockedRow,
	info: { kind: string; sources: string[]; typeOnly: boolean; svelteSource?: string },
	hosts: { ssr: SsrHost; browser: BrowserRowHost }
): Promise<RowShadowResult> {
	const lane: 'node' | 'browser' = row.evidence?.lane === 'browser' ? 'browser' : 'node';
	if (info.typeOnly && info.sources[0]) {
		return proveTypeOnlyRow(unitId, row, info.sources[0]);
	}
	if (lane === 'browser') {
		const spec = adaptBrowserRow(unitId, row);
		if (spec) return hosts.browser.runRow(unitId, row.caseId, spec);
		return {
			unitId,
			caseId: row.caseId,
			lane,
			verdict: 'not-expressible',
			reason: 'Browser row deferred to cej0t1 browserCase.ts / Haiku step build.'
		};
	}
	const fault = detectLaneFault(unitId, row, info.svelteSource);
	if (fault) return fault;

	if (info.svelteSource) {
		const rendered = await checkPlainNodeRenderRow(unitId, row, info.svelteSource, hosts.ssr);
		if (rendered) return rendered;
	}
	return {
		unitId,
		caseId: row.caseId,
		lane,
		verdict: 'not-expressible',
		reason:
			'Left to Haiku step build (requires fixture/mock synthesis beyond plain SSR/type proof).'
	};
}

export function parseUnitFilter(raw?: string): Set<string> | undefined {
	if (!raw) return undefined;
	if (existsSync(raw)) {
		const parsed = JSON.parse(readFileSync(raw, 'utf8'));
		const list: string[] = Array.isArray(parsed)
			? parsed.map((item) => String(item.unit ?? item.id ?? item))
			: Object.keys(parsed.units ?? parsed);
		return new Set(list.filter(Boolean));
	}
	return new Set(
		raw
			.split(',')
			.map((part) => part.trim())
			.filter(Boolean)
	);
}

export async function runShadowRouter(
	repoRoot: string,
	tasksDir: string,
	unitIds?: Set<string>,
	options?: { screenshotsDir?: string }
): Promise<ModuleShadowSummary[]> {
	const ssr = createSsrHost(repoRoot);
	const browser = createBrowserRowHost(repoRoot, options?.screenshotsDir);
	const summaries: ModuleShadowSummary[] = [];
	try {
		const files = readdirSync(tasksDir)
			.filter((f) => f.endsWith('.json'))
			.sort();
		for (const file of files) {
			const doc = JSON.parse(readFileSync(join(tasksDir, file), 'utf8')) as LockedTaskDoc;
			if (unitIds && !unitIds.has(doc.module)) continue;
			const { kind, sources } = loadUnitSources(repoRoot, doc.module);
			const typeOnly = isTypeOnlyModule(sources);
			const svelteSource = pickSvelteSource(sources);
			const rows = parseLockedRows(doc);
			const results: RowShadowResult[] = [];
			for (const row of rows) {
				results.push(
					await evaluateRow(
						doc.module,
						row,
						{ kind, sources, typeOnly, svelteSource },
						{ ssr, browser }
					)
				);
			}
			const proven = results.filter((r) => r.verdict === 'proven').length;
			const refused = results.filter((r) => r.verdict === 'refused').length;
			const contractDefect = results.filter((r) => r.verdict === 'contract-defect').length;
			const notExpressible = results.filter((r) => r.verdict === 'not-expressible').length;
			summaries.push({
				unitId: doc.module,
				total: results.length,
				expressible: proven + refused + contractDefect,
				proven,
				refused,
				contractDefect,
				notExpressible,
				rows: results
			});
		}
	} finally {
		await Promise.all([ssr.close(), browser.close()]);
	}
	return summaries.sort((a, b) => a.unitId.localeCompare(b.unitId));
}

export function formatShadowTable(summaries: ModuleShadowSummary[]): string {
	const lines = [
		'| Module | Total | Expressible | Proven | Refused | Contract defect |',
		'| --- | ---: | ---: | ---: | ---: | ---: |'
	];
	let t = 0,
		e = 0,
		p = 0,
		r = 0,
		d = 0;
	for (const s of summaries) {
		t += s.total;
		e += s.expressible;
		p += s.proven;
		r += s.refused;
		d += s.contractDefect;
		lines.push(
			`| ${s.unitId} | ${s.total} | ${s.expressible} | ${s.proven} | ${s.refused} | ${s.contractDefect} |`
		);
	}
	lines.push(
		`| **Total (${summaries.length} modules)** | **${t}** | **${e}** | **${p}** | **${r}** | **${d}** |`
	);
	return lines.join('\n');
}
