// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { mockRun, writeFailureEvidence } from './buildFailureEvidence';
import type { HandoffEffects, HandoffRequest } from './buildFailureHandoff.types';
import type { FailureSort } from './buildFailureSort.types';
import { turnsSpent } from './buildRetry';
import type { BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';
import { trackerCheckAnswers } from './buildTracker';

const created = z.object({ id: z.string().min(1) });
const checkedItem = z.object({
	id: z.string().min(1),
	title: z.string(),
	project: z.string().nullish()
});
const checked = z.object({ open: z.array(checkedItem), ignored: z.array(checkedItem) });
const toolFixModelSpec = 'gemini-4-neon:medium';

/** A hand-over is a report: one that has not come back by then is given up, and the build ends. */
export const handoffLimitMs = 120_000;

/** Wait for a hand-over no longer than its limit; the work itself is left to end on its own. */
function withinLimit<Sent>(work: Promise<Sent>): Promise<Sent> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, reject) => {
		const reason = `the hand-off did not return within ${handoffLimitMs / 1000} s`;
		timer = setTimeout(() => reject(new Error(reason)), handoffLimitMs);
	});
	return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Hand a part over through the build's port; a lost handover never changes a verdict. */
export async function handOver(run: TaskRun, part: BuildPart, sort: FailureSort) {
	const { build, plan, ports, receipt } = run;
	try {
		const input = { item: receipt.item, build, plan, part, sort };
		const sent = await withinLimit(ports.handoff!(input));
		part.handoff = { ...sent, rows: part.stages.length };
		return true;
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		part.handoff = { reason: reason.split('\n')[0].slice(0, 300) };
		return false;
	}
}

/**
 * Write the part's evidence. An escalated part opens one tracker item to fix the build tool,
 * never the page, and the evidence goes on it as a note. A split or variant request keeps its
 * evidence and opens nothing; a MOCK run opens nothing either.
 */
export async function handOffPart(request: HandoffRequest, effects: HandoffEffects) {
	const evidence = await writeFailureEvidence(request, effects.env);
	if (request.sort.action !== 'escalate' || mockRun(effects.env)) return { evidence };
	const toolFix = await openToolFix(request, evidence, effects);
	return { evidence, doctor: toolFix };
}

function stripPartNames(text: string, part: Pick<BuildPart, 'name' | 'component'>): string {
	let cleaned = text;
	for (const label of new Set([part.component, part.name].filter((s) => s && s.length >= 2))) {
		const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		cleaned = cleaned.replace(new RegExp(`\\b${escaped}\\b`, 'g'), '<part>');
	}
	return cleaned;
}

/** Normalize a stage detail into a part-agnostic root-cause signature so duplicates share one item. */
function rootCauseSignature(request: Pick<HandoffRequest, 'part' | 'sort'>): string {
	const last = request.part.stages.at(-1);
	const stage = last?.stage ?? 'unknown';
	const head = stripPartNames((last?.detail ?? '').split(/[\n|]/)[0].trim(), request.part);
	const normalized = head
		.replace(/\bjudge\s+[0-9a-f]{6,40}\b/gi, 'judge <hash>')
		.replace(/(?:\/[^\s:,)'"]+)+\/(?:packages|src|output|test)\/[^\s:,)'"]+/g, '<path>')
		.replace(/\b(?:packages|src|output|test)\/[^\s:,)'"]+/g, '<path>')
		.replace(/\bu_[a-z0-9]{6,}\b/gi, '<unit>')
		.replace(/\be\d+\b/g, '<el>')
		.replace(/\b\d+(?:[x,.]\d+)*\b/g, '<n>')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
	const seed = `${request.sort.kind}|${request.sort.rule}|${stage}|${normalized}`;
	return createHash('sha256').update(seed).digest('hex').slice(0, 8);
}

/** One deduplicated tracker title per root-cause failure signature across parts and builds. */
export function toolFixTitle(request: Pick<HandoffRequest, 'part' | 'sort'>): string {
	const stage = request.part.stages.at(-1)?.stage ?? 'unknown';
	const sig = rootCauseSignature(request);
	return `Tool fix: ${request.sort.kind} (${request.sort.rule}, ${stage}) [${sig}]`;
}

/** Find an open matching tool-fix item or open one on Neon medium with auto-launch disabled. */
async function resolveToolFix(effects: HandoffEffects, title: string) {
	const raw = await effects.call(['check', title, '--json'], trackerCheckAnswers);
	const found = checked.parse(JSON.parse(String(raw)));
	const same = (row: z.infer<typeof checkedItem>) =>
		row.title === title && (!row.project || row.project === 'harness');
	const ignored = found.ignored.find(same);
	if (ignored) throw new ExpectedCliError(`${title} (${ignored.id}) was ignored on the tracker.`);
	const open = found.open.find(same);
	if (open) return open.id;
	const added = await effects.call([
		'add',
		title,
		'--project',
		'harness',
		'--model',
		toolFixModelSpec,
		'--later',
		'--force',
		'--json'
	]);
	const id = created.parse(JSON.parse(String(added))).id;
	await effects.call(['unlaunch', id, '--never']).catch(() => undefined);
	return id;
}

/**
 * The one tool-fix item per root-cause signature. Opening it is the handover: if that fails
 * the part is handed over again on the next continue. A refused note never opens a second item.
 */
async function openToolFix(request: HandoffRequest, evidence: string, effects: HandoffEffects) {
	const { part } = request;
	const title = toolFixTitle(request);
	const id = part.handoff?.doctor ?? (await resolveToolFix(effects, title));
	const message = handoffMessage(request, evidence);
	await effects.call(['note', id, message]).catch(() => undefined);
	return id;
}

function handoffMessage({ item, plan, part, sort }: HandoffRequest, evidence: string) {
	const last = part.stages.at(-1);
	const detail = last ? `${last.stage}: ${last.detail.slice(0, 500)}` : 'no stages recorded';
	const turns = turnsSpent(part);
	const rule = `harness info build-rules (${sort.rule}, ${sort.kind}: ${sort.why})`;
	return `Tool fix for build ${item}: ${part.component} (${plan.name}) failed after ${turns} coder turn${turns === 1 ? '' : 's'}; fix the build tool, not the page, then start the build again. Evidence: ${evidence} | ${detail} | ${rule}`;
}
