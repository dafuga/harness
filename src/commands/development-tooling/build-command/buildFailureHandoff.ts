// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { mockRun, writeFailureEvidence } from './buildFailureEvidence';
import type { HandoffEffects, HandoffRequest } from './buildFailureHandoff.types';
import { turnsSpent } from './buildRetry';
import { built } from './buildTaskWaves';
import type { BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';

const settings = z.object({ failureDoctor: z.string().min(1).optional() });

/** The tracker item `harness.build.json` names to take failed parts; none without the file. */
async function failureDoctor(root: string) {
	const text = await readFile(join(root, 'harness.build.json'), 'utf8').catch(() => undefined);
	return text === undefined ? undefined : settings.parse(JSON.parse(text)).failureDoctor;
}

/** Trouble that is the host's or the budget's, never the script's. */
const notTheScript = new Set(['budget', 'infra', 'auth', 'spawn']);

/** Pure: a part that ended the run failed by its own build, and was not yet handed over as it is. */
function unhanded(part: BuildPart) {
	const last = part.stages.at(-1);
	if (built(part) || last?.result !== 'fail' || notTheScript.has(last.cause ?? '')) return false;
	return part.handoff?.rows !== part.stages.length;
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

/** Mark every part the run left failed and hand it over. A lost handover never changes a verdict. */
export async function handOffFailures(run: TaskRun, scope: BuildPart[]) {
	const { build, plan, ports, receipt } = run;
	if (!ports.handoff) return;
	for (const part of scope.filter(unhanded)) {
		try {
			const sent = await withinLimit(ports.handoff({ item: receipt.item, build, plan, part }));
			part.handoff = { ...sent, rows: part.stages.length };
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			part.handoff = { reason: reason.split('\n')[0].slice(0, 300) };
		}
		await run.save();
	}
}

/** Write the part's evidence and tell the doctor item; a note stands in when no session listens. */
export async function handOffPart(request: HandoffRequest, effects: HandoffEffects) {
	const evidence = await writeFailureEvidence(request, effects.env);
	const doctor = mockRun(effects.env) ? undefined : await failureDoctor(request.root);
	if (!doctor) return { evidence };
	const message = handoffMessage(request, evidence);
	await effects
		.call(['alert', doctor, message, '--peer'])
		.catch(() => effects.call(['note', doctor, message]));
	return { evidence, doctor };
}

/** Pure: which of the build rules decides a failed part, by what it spent and why it failed. */
export function handoffRule(turns: number, cause?: string): string {
	if (cause === 'differs') return 'never coded, a reuse question: Reuse and Variants';
	if (turns === 0) return 'never coded, a plan or host fault and no coder failure: Spent 8';
	return 'name the kind of failure before any rebuild: Spent 2';
}

function handoffMessage({ item, plan, part }: HandoffRequest, evidence: string) {
	const last = part.stages.at(-1)!;
	const turns = turnsSpent(part);
	const rule = `harness info build-rules (${handoffRule(turns, last.cause)})`;
	return `Failed part for the doctor: ${item} ${part.component} (${plan.name}) after ${turns} coder turn${turns === 1 ? '' : 's'}. Evidence: ${evidence} | ${last.stage}: ${last.detail.slice(0, 500)} | ${rule}`;
}
