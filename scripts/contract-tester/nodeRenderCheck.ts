import { parseHtml } from './htmlQuery';
import { checkComponentFile } from './browserRowOwnership';
import { expectedThrowName, verifyLockedEvidence } from './lockedEvidence';
import { evaluateChecked } from './nodeRenderEvaluate';
import type { LockedRow, NodeSsrSpec, RowShadowResult } from './shadowTypes';
import type { SsrHost, SsrOutcome, SsrRenderRequest } from './ssrHost.types';
import { planSsrStandIns } from './standInFiles';
import type { SsrStandIns, StandInFault } from './standIns.types';

export { createSsrHost } from './ssrHost';
export type { SsrHost } from './ssrHost.types';

const LOAD_TIMEOUT_MS = 60_000;
const HOST_GRACE_MS = 2_000;

/** Bounds a host call from this side too, so a host that never answers still yields a timeout. */
function bounded(
	call: Promise<SsrOutcome>,
	phase: 'load' | 'render',
	ms: number
): Promise<SsrOutcome> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<SsrOutcome>((done) => {
		timer = setTimeout(() => done({ kind: 'timeout', phase, ms }), ms + HOST_GRACE_MS);
	});
	return Promise.race([call, deadline]).finally(() => clearTimeout(timer));
}

async function renderRow(
	row: LockedRow,
	host: SsrHost,
	standIns: SsrStandIns,
	timeoutMs: number
): Promise<SsrOutcome> {
	const spec = row.ssr!;
	const used = standIns.functions.length + standIns.builds.length + standIns.modules.length;
	const req: SsrRenderRequest = {
		pkgDir: spec.pkgDir,
		componentFile: spec.componentFile.startsWith(spec.pkgDir + '/')
			? '/' + spec.componentFile.slice(spec.pkgDir.length + 1)
			: spec.componentFile,
		props: spec.props ?? {},
		snippets: spec.snippets ?? {},
		throwsName: expectedThrowName(row.evidence?.throws),
		...(used ? { standIns } : {})
	};
	const loaded = await bounded(host.load(req, LOAD_TIMEOUT_MS), 'load', LOAD_TIMEOUT_MS);
	if (loaded.kind !== 'ok') return loaded;
	return bounded(host.render(req, timeoutMs), 'render', timeoutMs);
}

function checkRendered(
	ctx: { unitId: string; caseId: string },
	row: LockedRow,
	body: string
): RowShadowResult {
	const root = parseHtml(body);
	const observedValues: unknown[] = [];
	for (const check of row.ssr!.checks) {
		const res = evaluateChecked(root, check);
		if (res.status !== 'pass') {
			const verdict = res.status === 'invalid' ? 'not-expressible' : 'refused';
			return { ...ctx, lane: 'node', verdict, stage: 'assertion', reason: res.error };
		}
		observedValues.push(res.observed);
	}
	const ev = verifyLockedEvidence(observedValues, undefined, row.evidence);
	if (!ev.ok) {
		return { ...ctx, lane: 'node', verdict: ev.verdict, stage: 'assertion', reason: ev.reason };
	}
	return {
		...ctx,
		lane: 'node',
		verdict: 'proven',
		reason: `ssr-check: verified ${row.ssr!.checks.length} structured check(s) against locked evidence.`
	};
}

function outcomeResult(
	ctx: { unitId: string; caseId: string },
	row: LockedRow,
	out: Exclude<SsrOutcome, { kind: 'ok' }>
): RowShadowResult {
	if (out.kind === 'timeout') {
		const reason = `SSR ${out.phase} exceeded its ${out.ms}ms deadline; the worker was killed.`;
		return { ...ctx, lane: 'node', verdict: 'timeout', stage: 'mount', reason };
	}
	if (out.kind === 'crashed') {
		return { ...ctx, lane: 'node', verdict: 'not-expressible', stage: 'mount', reason: out.reason };
	}
	if (out.kind === 'setup') return { ...ctx, lane: 'node', stage: 'bind/setup', ...out.fault };
	const ev = verifyLockedEvidence([], out.error, row.evidence);
	return ev.ok
		? {
				...ctx,
				lane: 'node',
				verdict: 'proven',
				reason: 'ssr-check: thrown error matched locked throws.'
			}
		: { ...ctx, lane: 'node', verdict: ev.verdict, stage: 'mount', reason: ev.reason };
}

export async function checkPlainNodeRenderRow(
	unitId: string,
	row: LockedRow,
	host: SsrHost,
	timeoutMs = 10_000
): Promise<RowShadowResult | null> {
	if ((row.evidence?.lane ?? 'node') !== 'node' || !row.ssr) return null;
	const ctx = { unitId, caseId: row.caseId ?? 'unnamed' };
	if (!hasAssertions(row)) {
		const reason = 'Structured SSR check has no assertions.';
		return { ...ctx, lane: 'node', verdict: 'not-expressible', stage: 'assertion', reason };
	}
	const standIns = planRow(unitId, row.ssr, host);
	if ('verdict' in standIns) return { ...ctx, lane: 'node', stage: 'bind/setup', ...standIns };
	const out = await renderRow(row, host, standIns, timeoutMs);
	return out.kind === 'ok' ? checkRendered(ctx, row, out.body) : outcomeResult(ctx, row, out);
}

function hasAssertions(row: LockedRow): boolean {
	const expectsThrow = row.evidence?.throws !== undefined && row.evidence?.throws !== null;
	return expectsThrow || (Array.isArray(row.ssr?.checks) && row.ssr.checks.length > 0);
}

/** Checks the rendered file and the row's stand-in data before anything is loaded. */
function planRow(unitId: string, ssr: NodeSsrSpec, host: SsrHost): SsrStandIns | StandInFault {
	const owned = host.owned(unitId);
	const file = checkComponentFile(host.root, unitId, ssr, owned);
	if (!('component' in file)) return file;
	return planSsrStandIns({ root: host.root, unitId, owned, component: file.component }, ssr);
}
