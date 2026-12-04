// @harness-uid u_xcmop4i5wf
import {
	hasClass,
	nodeText,
	parseHtml,
	queryAll,
	queryOne,
	UnsupportedSelectorError
} from './htmlQuery';
import type { HtmlNode } from './htmlQuery.types';
import { checkComponentFile } from './browserRowOwnership';
import { expectedThrowName, verifyLockedEvidence } from './lockedEvidence';
import type { LockedRow, NodeSsrCheck, RowShadowResult } from './shadowTypes';
import type { SsrHost, SsrOutcome, SsrRenderRequest } from './ssrHost.types';
import type { SsrCheckResult } from './nodeRenderCheck.types';

export { createSsrHost } from './ssrHost';
export type { SsrHost } from './ssrHost.types';

const LOAD_TIMEOUT_MS = 60_000;
const HOST_GRACE_MS = 2_000;

function evaluateCount(
	root: HtmlNode,
	check: Extract<NodeSsrCheck, { kind: 'count' }>
): SsrCheckResult {
	const actual = queryAll(root, check.selector).length;
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: {
				status: 'fail',
				error: `${check.selector} count was ${actual}, expected ${check.equals}.`
			};
}

function evaluateText(
	el: HtmlNode,
	check: Extract<NodeSsrCheck, { kind: 'text' }>
): SsrCheckResult {
	if (check.equals === undefined) {
		return { status: 'invalid', error: 'SSR text check requires exact equals.' };
	}
	const actual = nodeText(el).trim();
	if (actual !== check.equals) {
		return {
			status: 'fail',
			error: `text was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`
		};
	}
	return { status: 'pass', observed: actual };
}

function evaluateAttr(
	el: HtmlNode,
	check: Extract<NodeSsrCheck, { kind: 'attr' }>
): SsrCheckResult {
	const actual = check.name in el.attrs ? el.attrs[check.name] : null;
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: {
				status: 'fail',
				error: `attr ${check.name} was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`
			};
}

function evaluateHasAttr(
	el: HtmlNode,
	check: Extract<NodeSsrCheck, { kind: 'hasAttr' }>
): SsrCheckResult {
	const actual = check.name in el.attrs;
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: {
				status: 'fail',
				error: `hasAttr(${check.name}) was ${actual}, expected ${check.equals}.`
			};
}

function evaluateHasClass(
	el: HtmlNode,
	check: Exclude<NodeSsrCheck, { kind: 'count' | 'text' | 'attr' | 'hasAttr' }>
): SsrCheckResult {
	const actual = hasClass(el, check.name);
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: { status: 'fail', error: `hasClass(${check.name}) was ${actual}, expected ${check.equals}.` };
}

function evaluateSsrCheck(root: HtmlNode, check: NodeSsrCheck): SsrCheckResult {
	if (check.kind === 'count') return evaluateCount(root, check);
	const el = queryOne(root, check.selector);
	if (!el)
		return { status: 'fail', error: `Missing element matching ${check.selector} in SSR output.` };
	if (check.kind === 'text') return evaluateText(el, check);
	if (check.kind === 'attr') return evaluateAttr(el, check);
	if (check.kind === 'hasAttr') return evaluateHasAttr(el, check);
	return evaluateHasClass(el, check);
}

function evaluateChecked(root: HtmlNode, check: NodeSsrCheck): SsrCheckResult {
	try {
		return evaluateSsrCheck(root, check);
	} catch (err) {
		if (err instanceof UnsupportedSelectorError) return { status: 'invalid', error: err.message };
		throw err;
	}
}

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

async function renderRow(row: LockedRow, host: SsrHost, timeoutMs: number): Promise<SsrOutcome> {
	const spec = row.ssr!;
	const req: SsrRenderRequest = {
		pkgDir: spec.pkgDir,
		componentFile: spec.componentFile.startsWith(spec.pkgDir + '/')
			? '/' + spec.componentFile.slice(spec.pkgDir.length + 1)
			: spec.componentFile,
		props: spec.props ?? {},
		snippets: spec.snippets ?? {},
		throwsName: expectedThrowName(row.evidence?.throws)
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
	const expectsThrow = row.evidence?.throws !== undefined && row.evidence?.throws !== null;
	if ((!Array.isArray(row.ssr.checks) || row.ssr.checks.length === 0) && !expectsThrow) {
		const reason = 'Structured SSR check has no assertions.';
		return { ...ctx, lane: 'node', verdict: 'not-expressible', stage: 'assertion', reason };
	}
	const file = checkComponentFile(host.root, unitId, row.ssr, host.owned(unitId));
	if (!('component' in file)) {
		return {
			...ctx,
			lane: 'node',
			verdict: file.verdict,
			stage: 'bind/setup',
			reason: file.reason
		};
	}
	const out = await renderRow(row, host, timeoutMs);
	return out.kind === 'ok' ? checkRendered(ctx, row, out.body) : outcomeResult(ctx, row, out);
}
