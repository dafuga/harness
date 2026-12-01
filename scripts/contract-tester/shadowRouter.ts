import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withDeadline } from './browserRowDeadline';
import { createBrowserRowHost, type BrowserRowHost } from './browserRowHost';
import { runBrowserLaneRow } from './browserRowRoute';
import { decideCallRow } from './callRow';
import { decidingLane, detectLaneFault } from './laneFaults';
import { countVerdicts } from './requireAll';
import { checkPlainNodeRenderRow, createSsrHost, type SsrHost } from './nodeRenderCheck';
import type { LockedRow, LockedTaskDoc, ModuleShadowSummary, RowShadowResult } from './shadowTypes';
import { isTypeOnlyModule, proveTypeOnlyRow } from './typeCompileProof';

/** How long closing the render worker and the browser may take once every row is decided. */
const CLOSE_MS = 10_000;

function loadUnitSources(repoRoot: string, unitId: string): { kind: string; sources: string[] } {
	const unitPath = join(repoRoot, 'specification/units', `${unitId}.json`);
	if (!existsSync(unitPath)) return { kind: 'unknown', sources: [] };
	const unit = JSON.parse(readFileSync(unitPath, 'utf8'));
	const files: string[] = Array.isArray(unit.owns?.source) ? unit.owns.source : [];
	return { kind: String(unit.kind ?? 'unknown'), sources: files.map((f) => resolve(repoRoot, f)) };
}

function parseLockedRows(doc: LockedTaskDoc): LockedRow[] {
	const start = doc.instructions.indexOf('{');
	if (start === -1) return [];
	const spec = JSON.parse(doc.instructions.slice(start));
	return Array.isArray(spec.exampleTests) ? spec.exampleTests : [];
}

/** A node-lane row the browser decides keeps its declared lane and names the lane that decided. */
async function decideInBrowser(
	host: BrowserRowHost,
	unitId: string,
	row: LockedRow
): Promise<RowShadowResult> {
	const decided = await runBrowserLaneRow(host, unitId, row);
	if (row.evidence?.lane === 'browser') return decided;
	return { ...decided, lane: 'node', decidedBy: 'browser' };
}

async function evaluateRow(
	unitId: string,
	row: LockedRow,
	info: { sources: string[]; typeOnly: boolean },
	hosts: { ssr: SsrHost; browser: BrowserRowHost }
): Promise<RowShadowResult> {
	const caseId = row.caseId ?? 'unnamed';
	const lane: 'node' | 'browser' = row.evidence?.lane === 'browser' ? 'browser' : 'node';
	if ((info.typeOnly || row.typeCheck !== undefined) && info.sources.length > 0) {
		return proveTypeOnlyRow(unitId, row, info.sources);
	}
	if (decidingLane(row) === 'browser') return decideInBrowser(hosts.browser, unitId, row);
	const fault = detectLaneFault(unitId, row);
	if (fault) return fault;

	const rendered = await checkPlainNodeRenderRow(unitId, row, hosts.ssr);
	if (rendered) return rendered;

	return {
		unitId,
		caseId,
		lane,
		verdict: 'not-expressible',
		reason: 'Contract check lacks a structured execution spec.'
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

function summarizeModule(unitId: string, results: RowShadowResult[]): ModuleShadowSummary {
	const proven = results.filter((r) => r.verdict === 'proven').length;
	const refused = results.filter((r) => r.verdict === 'refused').length;
	const contractDefect = results.filter((r) => r.verdict === 'contract-defect').length;
	const timedOut = results.filter((r) => r.verdict === 'timeout').length;
	const notExpressible = results.filter((r) => r.verdict === 'not-expressible').length;
	return {
		unitId,
		total: results.length,
		expressible: proven + refused + contractDefect + timedOut,
		proven,
		refused,
		contractDefect,
		timedOut,
		notExpressible,
		verdicts: countVerdicts(results),
		rows: results
	};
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
			const { sources } = loadUnitSources(repoRoot, doc.module);
			const typeOnly = isTypeOnlyModule(sources);
			const rows = parseLockedRows(doc);
			const results: RowShadowResult[] = [];
			for (const row of rows) {
				const called = await decideCallRow(repoRoot, doc.module, row);
				results.push(
					called ?? (await evaluateRow(doc.module, row, { sources, typeOnly }, { ssr, browser }))
				);
			}
			summaries.push(summarizeModule(doc.module, results));
		}
	} finally {
		// A close that never returns must not hold back verdicts that are already decided.
		const closing = Promise.all([ssr.close(), browser.close()]);
		await withDeadline(closing, CLOSE_MS, 'mount', 'Closing the lanes').catch(() => undefined);
	}
	return summaries.sort((a, b) => a.unitId.localeCompare(b.unitId));
}

export function formatShadowTable(summaries: ModuleShadowSummary[]): string {
	const lines = [
		'| Module | Total | Expressible | Proven | Refused | Contract defect | Timeout |',
		'| --- | ---: | ---: | ---: | ---: | ---: | ---: |'
	];
	let t = 0,
		e = 0,
		p = 0,
		r = 0,
		d = 0,
		to = 0;
	for (const s of summaries) {
		t += s.total;
		e += s.expressible;
		p += s.proven;
		r += s.refused;
		d += s.contractDefect;
		to += s.timedOut;
		lines.push(
			`| ${s.unitId} | ${s.total} | ${s.expressible} | ${s.proven} | ${s.refused} | ${s.contractDefect} | ${s.timedOut} |`
		);
	}
	lines.push(
		`| **Total (${summaries.length} modules)** | **${t}** | **${e}** | **${p}** | **${r}** | **${d}** | **${to}** |`
	);
	return lines.join('\n');
}
