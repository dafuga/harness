// @harness-uid u_kvy7xxqzmk
import type { Page } from 'playwright';
import { DeadlineError, isTimeoutError } from './browserRowDeadline';
import { readCheckedPageError } from './browserRowErrors';
import { runChecksSettled, type SettleTiming } from './browserRowSettle';
import type { BrowserRowSpec } from './browserRowTypes';
import { verifyLockedEvidence } from './lockedEvidence';
import type { FailureStage, LockedEvidence, RowShadowResult, ShadowVerdict } from './shadowTypes';
import type { RowCtx, RowIds } from './browserRowLane.types';
import type { UntrustedValue } from './untrustedValue.types';
export type { RowCtx, RowIds } from './browserRowLane.types';

export function rowRes(
	ids: RowIds,
	verdict: ShadowVerdict,
	reason: string,
	stage?: FailureStage
): RowShadowResult {
	return {
		unitId: ids.unitId,
		caseId: ids.caseId,
		lane: 'browser',
		verdict,
		...(stage ? { stage } : {}),
		reason,
		...(ids.screenshotPath ? { screenshotPath: ids.screenshotPath } : {})
	};
}

/** Locked evidence with `throws: null` (the pipeline's "no throw") normalized to absent. */
export function normalizeEvidence(evidence?: LockedEvidence): LockedEvidence | undefined {
	if (!evidence || (evidence.throws !== null && evidence.throws !== false)) return evidence;
	const rest = { ...evidence };
	delete rest.throws;
	return rest;
}

const CHECK_VERDICT = { fail: 'refused', invalid: 'not-expressible', defect: 'contract-defect' };

function needsTrustedAction(spec: BrowserRowSpec): boolean {
	const trusted = new Set(['click', 'fill', 'press']);
	return !spec.renderOnly && (spec.actions ?? []).some((a) => trusted.has(a.kind));
}

export async function evaluateRowOutcome(
	page: Page,
	spec: BrowserRowSpec,
	ctx: RowCtx
): Promise<RowShadowResult> {
	if (needsTrustedAction(spec)) {
		const seen = await page.evaluate(() => {
			const g = globalThis as Record<string, unknown>;
			return { acted: Boolean(g.__contractTrustedActions), stayed: 'contractCalls' in g };
		});
		if (!seen.stayed) {
			const why = `A full page navigation replaced the case document during the actions (now at ${page.url()}).`;
			return rowRes(ctx, 'refused', why, 'action');
		}
		if (!seen.acted)
			return rowRes(ctx, 'refused', 'No trusted user action was observed.', 'action');
	}
	const checks = await runChecksSettled(page, spec.checks, ctx.initialHistory, ctx.timing);
	if (checks.status !== 'pass') {
		return rowRes(ctx, CHECK_VERDICT[checks.status] as ShadowVerdict, checks.error, 'assertion');
	}
	// Page errors are read only after every check and the settle window have run.
	const checked = await readCheckedPageError(page, ctx.evidence?.throws);
	const pageError = checked ?? ctx.errors[0];
	if (pageError && ctx.evidence?.throws === undefined) {
		const msg = ctx.errors.map((e) => `${e.name}: ${e.message}`).join('; ');
		return rowRes(ctx, 'refused', `Page error: ${msg}`, 'assertion');
	}
	const ev = verifyLockedEvidence(checks.observed, pageError, ctx.evidence);
	if (!ev.ok) return rowRes(ctx, ev.verdict, ev.reason, 'assertion');
	return rowRes(
		ctx,
		'proven',
		`browser-check: verified ${spec.checks.length} structured check(s) against locked evidence in Chromium.`
	);
}

export function handleCaughtError(
	ids: RowIds,
	err: UntrustedValue,
	stage: FailureStage,
	evidence?: LockedEvidence
): RowShadowResult {
	const message = (err as { message?: unknown } | null)?.message;
	const msg = typeof message === 'string' ? message : String(err);
	if (isTimeoutError(err)) {
		return rowRes(ids, 'timeout', msg, err instanceof DeadlineError ? err.stage : stage);
	}
	if (evidence?.throws !== undefined) {
		const ev = verifyLockedEvidence([], err, evidence);
		return ev.ok
			? rowRes(ids, 'proven', 'browser-check: thrown error matched locked throws.')
			: rowRes(ids, ev.verdict, ev.reason, 'assertion');
	}
	return rowRes(ids, 'refused', msg, stage);
}
