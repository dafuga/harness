// @harness-uid u_kw7hf3onif
import { adoptKeptPart } from './buildAdopt';
import { failureFacts } from './buildFailureFacts';
import { handOver } from './buildFailureHandoff';
import { sortFailure } from './buildFailureSort';
import type { Acted, FailureSort } from './buildFailureSort.types';
import { turnsSpent } from './buildRetry';
import { built } from './buildTaskWaves';
import type { BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';
import type { PartReport } from './part-tester/partTester.types';

/** Trouble that is the host's or the budget's and already retries free: it is no failure to sort. */
const retriesAlready = new Set(['budget', 'infra', 'auth', 'spawn']);

const failed = (part: BuildPart) => !built(part) && part.stages.at(-1)?.result === 'fail';

/** Pure: a part that ended the run failed by its own build, and was not yet acted on as it is. */
export function unsorted(part: BuildPart) {
	const last = part.stages.at(-1);
	if (!failed(part) || retriesAlready.has(last?.cause ?? '')) return false;
	const rows = part.stages.length;
	return part.sorted?.rows !== rows && part.handoff?.rows !== rows;
}

/** A tracker note is a report: failing to post one never changes what was done. */
function tell({ ports, receipt }: TaskRun, part: BuildPart, sort: FailureSort, what: string) {
	const head = `[build:${receipt.item}] ${part.component}: ${sort.kind} failure (${sort.rule})`;
	return ports.note(`${head}: ${what}`).catch(() => undefined);
}

function request(run: TaskRun, part: BuildPart, sort: FailureSort) {
	const asked = sort.action === 'split' ? 'split request' : 'variant request';
	const evidence = part.handoff?.evidence ? ` | Evidence: ${part.handoff.evidence}` : '';
	const difference = part.stages.at(-1)!.detail.slice(0, 300);
	return `${asked} for ${part.target} on ${run.plan.name}: ${sort.why} | ${difference}${evidence}`;
}

/** Split, variant request and escalate: the port keeps the evidence; only escalate alerts. */
async function handOn(run: TaskRun, part: BuildPart, sort: FailureSort): Promise<Acted> {
	const sorted = { ...sort, ...(part.sorted?.freeUsed ? { freeUsed: true as const } : {}) };
	part.sorted = sorted;
	const sent = await handOver(run, part, sort);
	if (sent) {
		part.sorted = { ...sorted, rows: part.stages.length };
		if (sort.action !== 'escalate') await tell(run, part, sort, request(run, part, sort));
	}
	await run.save();
	return sent ? 'done' : 'lost';
}

/** Judge the kept candidate again as `harness build adopt` does: no task and no coder turn. */
async function rejudgeKept(run: TaskRun, part: BuildPart, sort: FailureSort): Promise<Acted> {
	const kept = run.ports.kept!;
	let report: PartReport | undefined;
	const effects = {
		...kept,
		report: async (...args: Parameters<typeof kept.report>) => (report = await kept.report(...args))
	};
	const { receipt, plan, ports, build } = run;
	const save = () => run.save();
	try {
		const adopt = { receipt, plan, ports, effects, save, changeOut: build.changeOut };
		const { result } = await adoptKeptPart(adopt, { part: part.name });
		await tell(run, part, sort, `judged again with no coder turn (${sort.action}): ${result}`);
		if (result !== 'pass') return actOn(run, part, report);
		part.sorted = { ...part.sorted!, rows: part.stages.length };
		await run.save();
		return 'passed';
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		const why = `${sort.why}; the rejudge was refused: ${said.split('\n')[0].slice(0, 200)}`;
		return handOn(run, part, { ...sort, action: 'escalate', why });
	}
}

/** The part's one free rejudge: of its candidate, or by running it again when it was never coded. */
async function freely(run: TaskRun, part: BuildPart, sort: FailureSort): Promise<Acted> {
	const kept = Boolean(part.checkpoint && run.build.judge && run.ports.kept);
	const never = !kept && turnsSpent(part) === 0;
	// A build that was stopped or has no budget left runs nothing again: the free run is kept.
	if (never && (run.stopped || !run.budget.affordable())) return 'done';
	part.sorted = { ...sort, freeUsed: true };
	await run.save();
	if (kept) return rejudgeKept(run, part, sort);
	if (!never) return actOn(run, part);
	await tell(run, part, sort, 'free rejudge: it runs again with its retry unused');
	return 'again';
}

async function actOn(run: TaskRun, part: BuildPart, report?: PartReport): Promise<Acted> {
	const sort = sortFailure(await failureFacts(run, part, report), part.sorted?.freeUsed);
	const free = sort.action === 'rejudge' || sort.action === 'adopt';
	return free ? freely(run, part, sort) : handOn(run, part, sort);
}

/**
 * Sort every part the run left failed and take its action: a free rejudge, an adoption, a split
 * or variant request, or the escalation. A part that now passes or may run again has `rerun`
 * build what it can, with the other failed parts held. Each part gets one free rejudge, so it
 * ends. A build whose ports hand nothing over sorts nothing.
 */
export async function settleFailures(
	run: TaskRun,
	scope: BuildPart[],
	rerun: (held: Set<BuildPart>) => Promise<void>
) {
	if (!run.ports.handoff) return;
	const lost = new Set<BuildPart>();
	for (;;) {
		const again = new Set<BuildPart>();
		let passed = false;
		for (const part of scope.filter((row) => unsorted(row) && !lost.has(row))) {
			const acted = await actOn(run, part);
			if (acted === 'again') again.add(part);
			if (acted === 'lost') lost.add(part);
			passed ||= acted === 'passed';
		}
		if (run.stopped || (!again.size && !passed)) return;
		await rerun(new Set(scope.filter((part) => failed(part) && !again.has(part))));
	}
}
