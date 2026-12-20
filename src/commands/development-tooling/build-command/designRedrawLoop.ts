// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord } from '../factory-command/factoryBuild.types';
import type {
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from '../factory-command/factoryRun.types';
import type {
	DesignDevice,
	DesignRecheckCall,
	RedrawRecheckParams
} from './designRedrawLoop.types';

const devices: readonly DesignDevice[] = ['desktop', 'tablet', 'phone'];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boardHasIssue(board: unknown): boolean {
	if (!isRecord(board)) return true;
	const okStatus = !board.status || ['clean', 'passed', 'ok'].includes(String(board.status));
	return (
		board.passed === false ||
		board.clean === false ||
		!okStatus ||
		(Array.isArray(board.issues) && board.issues.length > 0)
	);
}

export function hasReviewIssues(report: Record<string, unknown>): boolean {
	if (Array.isArray(report.artboards) && report.artboards.some(boardHasIssue)) return true;
	const lists = [report.issues, report['structural-problems']];
	if (lists.some((list) => Array.isArray(list) && list.length > 0)) return true;
	return report.status !== undefined && report.status !== 'clean';
}

export function isCleanReviewReport(report: unknown): report is Record<string, unknown> {
	if (!isRecord(report)) return false;
	const claimed = report.clean === true || report.passed === true || report.status === 'clean';
	return claimed && report.clean !== false && report.passed !== false && !hasReviewIssues(report);
}

function deviceName(value: unknown): DesignDevice | undefined {
	if (typeof value !== 'string') return undefined;
	const lower = value.trim().toLowerCase();
	return devices.find((device) => device === lower);
}

function failingReportDevices(report: unknown): Set<DesignDevice> {
	const failing = new Set<DesignDevice>();
	if (!isRecord(report)) return failing;
	const add = (value: unknown) => {
		const device = deviceName(value);
		if (device) failing.add(device);
	};
	for (const board of Array.isArray(report.artboards) ? report.artboards : []) {
		if (isRecord(board) && boardHasIssue(board)) add(board.device);
	}
	for (const issue of Array.isArray(report.issues) ? report.issues : []) {
		if (isRecord(issue)) add(issue.device);
	}
	return failing;
}

function titleDevice(html: string): DesignDevice | undefined {
	const title = html.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1] ?? '';
	const matches = devices.filter((device) => new RegExp(`\\b${device}\\b`, 'i').test(title));
	return matches.length === 1 ? matches[0] : undefined;
}

function pickTargetDevice(
	named: Set<DesignDevice>,
	report: unknown,
	html: string
): DesignDevice | undefined {
	if (named.size === 1) return [...named][0];
	const failing = failingReportDevices(report);
	return failing.size === 1 ? [...failing][0] : titleDevice(html);
}

function applyRevisedObject(htmlMap: unknown, setHtml: (d: DesignDevice, h: unknown) => void) {
	if (!isRecord(htmlMap)) return;
	for (const device of devices) setHtml(device, htmlMap[device] ?? htmlMap[device + '-html']);
}

function applyRevisedEntries(
	bag: FactoryJsonRecord,
	entries: unknown,
	setHtml: (d: DesignDevice, h: unknown) => void
): Set<DesignDevice> {
	const named = new Set<DesignDevice>();
	if (!Array.isArray(entries)) return named;
	for (const entry of entries) {
		const device = isRecord(entry) ? deviceName(entry.device) : undefined;
		if (!device) continue;
		named.add(device);
		if (typeof entry.artboard === 'string' && entry.artboard.trim())
			bag[device + '-artboard'] = entry.artboard;
		setHtml(device, entry.html);
	}
	return named;
}

/** Merge revised redraw outputs into the bag's per-device HTML/artboard fields before rechecking. */
export function applyRevisedArtifacts(
	bag: FactoryJsonRecord,
	outputs: FactoryJsonRecord,
	previousReport: unknown
): void {
	const updated: DesignDevice[] = [];
	const setHtml = (device: DesignDevice, html: unknown) => {
		if (typeof html !== 'string' || !html.trim()) return;
		bag[device + '-html'] = html;
		if (!updated.includes(device)) updated.push(device);
	};
	applyRevisedObject(outputs['revised-html'], setHtml);
	const named = applyRevisedEntries(bag, outputs['revised-artboards'], setHtml);
	const rawHtml = outputs['revised-html'];
	if (typeof rawHtml === 'string' && rawHtml.trim() && updated.length === 0) {
		const target = pickTargetDevice(named, previousReport, rawHtml);
		if (target) setHtml(target, rawHtml);
	}
	if (typeof rawHtml !== 'string' && updated.length > 0)
		bag['revised-html'] = bag[updated[0] + '-html'];
}

function structuralFailureReport(error: string): FactoryJsonRecord {
	return {
		status: 'failed',
		passed: false,
		clean: false,
		summary: error,
		issues: [error],
		'structural-problems': [error]
	};
}

function failMaxRounds(receipts: FactoryRunStepReceipt[], maxRounds: number): 'stop' {
	receipts.push({
		stepId: 'redraw-problem-layouts',
		status: 'failed',
		attempts: maxRounds,
		costUsd: 0,
		outputs: [],
		error: `Self-check remained unclean after ${maxRounds} redraw rounds.`,
		errorCode: 'SELF_CHECK_NOT_CLEAN'
	});
	return 'stop';
}

async function runRecheckRound(
	params: RedrawRecheckParams,
	round: number,
	maxRounds: number
): Promise<'clean' | 'stop' | 'retry'> {
	const { bag, receipts, runStep } = params;
	const check = await runStep('run-self-check');
	if (check.receipt.status === 'failed') {
		if (check.receipt.errorCode !== 'SELF_CHECK_NOT_CLEAN' || round >= maxRounds) return 'stop';
		const message = check.receipt.error ?? 'Self-check failed.';
		check.receipt.status = 'skipped';
		check.receipt.error = `retried after SELF_CHECK_NOT_CLEAN: ${message}`;
		bag['self-check-report'] = structuralFailureReport(message);
		return 'retry';
	}
	const review = await runStep('ai-vision-review');
	if (review.receipt.status === 'failed') return 'stop';
	if (isCleanReviewReport(bag['self-check-report'])) return 'clean';
	return round >= maxRounds ? failMaxRounds(receipts, maxRounds) : 'retry';
}

/**
 * Run `redraw-problem-layouts` and, when the pre-redraw report was unclean, loop
 * `run-self-check` and `ai-vision-review` on revised artifacts before `save-run-json`.
 */
export async function runWithDesignRecheck(params: DesignRecheckCall): Promise<boolean> {
	const { factoryName, bag, step, receipts, runStep } = params;
	const needsRecheck =
		factoryName === 'UIDesignFactory' &&
		step.id === 'redraw-problem-layouts' &&
		!isCleanReviewReport(bag['self-check-report']);
	const result = await runStep(step.id);
	if (result.receipt.status === 'failed') return step.failurePolicy !== 'continue';
	if (!needsRecheck) return false;
	return recheckRedrawnDesign({ bag, step, outputs: result.outputs, receipts, runStep });
}

function maxFixRounds(step: FactoryRunStepSpec): number {
	const loop = (step as { fixLoop?: { maxRounds?: unknown } }).fixLoop;
	return typeof loop?.maxRounds === 'number' && Number.isFinite(loop.maxRounds)
		? Math.max(1, Math.floor(loop.maxRounds))
		: 2;
}

/**
 * Re-run `run-self-check` and `ai-vision-review` on revised artifacts after a non-clean redraw.
 * Returns `true` when the flow must stop before `save-run-json`.
 */
export async function recheckRedrawnDesign(params: RedrawRecheckParams): Promise<boolean> {
	const { bag, step, runStep } = params;
	const maxRounds = maxFixRounds(step);
	let latest = params.outputs;
	let previousReport = bag['self-check-report'];
	for (let round = 1; ; round += 1) {
		applyRevisedArtifacts(bag, latest, previousReport);
		const verdict = await runRecheckRound(params, round, maxRounds);
		if (verdict === 'clean') return false;
		if (verdict === 'stop') return true;
		previousReport = bag['self-check-report'];
		const redrawn = await runStep('redraw-problem-layouts');
		if (redrawn.receipt.status === 'failed') return true;
		latest = redrawn.outputs;
	}
}
