// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { mockRun, writeFailureEvidence } from './buildFailureEvidence';
import type { HandoffEffects, HandoffRequest } from './buildFailureHandoff.types';
import type { FailureSort } from './buildFailureSort.types';
import { turnsSpent } from './buildRetry';
import type { BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';

const settings = z.object({ failureDoctor: z.string().min(1).optional() });

/** The tracker item `harness.build.json` names to take failed parts; none without the file. */
async function failureDoctor(root: string) {
	const text = await readFile(join(root, 'harness.build.json'), 'utf8').catch(() => undefined);
	return text === undefined ? undefined : settings.parse(JSON.parse(text)).failureDoctor;
}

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
 * Write the part's evidence; an escalated one is told to the doctor item, a note standing in
 * when no session listens. A split or variant request keeps its evidence and alerts nobody.
 */
export async function handOffPart(request: HandoffRequest, effects: HandoffEffects) {
	const evidence = await writeFailureEvidence(request, effects.env);
	const quiet = request.sort.action !== 'escalate' || mockRun(effects.env);
	const doctor = quiet ? undefined : await failureDoctor(request.root);
	if (!doctor) return { evidence };
	const message = handoffMessage(request, evidence);
	await effects
		.call(['alert', doctor, message, '--peer'])
		.catch(() => effects.call(['note', doctor, message]));
	return { evidence, doctor };
}

function handoffMessage({ item, plan, part, sort }: HandoffRequest, evidence: string) {
	const last = part.stages.at(-1)!;
	const turns = turnsSpent(part);
	const rule = `harness info build-rules (${sort.rule}, ${sort.kind}: ${sort.why})`;
	return `Failed part for the doctor: ${item} ${part.component} (${plan.name}) after ${turns} coder turn${turns === 1 ? '' : 's'}. Evidence: ${evidence} | ${last.stage}: ${last.detail.slice(0, 500)} | ${rule}`;
}
