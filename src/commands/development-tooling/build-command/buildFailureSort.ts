// @harness-uid u_kw7hf3onif
import type { FailureFacts, FailureSort } from './buildFailureSort.types';
import { turnsSpent } from './buildRetry';
import { unreadSeen } from './part-tester/partUnread';

/** The host lost the worker or the browser: nothing was judged and nobody's code is at fault. */
const hostTrouble =
	/worker idle: no result|cannot be retried while its owner|target page, context or browser has been closed/i;

/** The tester or its computer could not judge: Spent 3. */
const testerTrouble =
	/left no tester report|does not match how this computer renders|(black|unstyled) picture|stylesheet (is )?(missing|not loaded)|\.svelte-kit[^\n]{0,40}(missing|not found)|missing [^\n]{0,40}\.svelte-kit|decoder? error|could not decode|look (was )?not judged/i;

/** Pure: these words of a verdict name a fault of the host or the tester, never of the code. */
export const judgeFault = (words: string) => hostTrouble.test(words) || testerTrouble.test(words);

/** Checks that a picture alone can argue about: Spent 4. */
const visualChecks = new Set(['style', 'surface', 'picture', 'look']);

const sort = (
	rule: FailureSort['rule'],
	kind: FailureSort['kind'],
	action: FailureSort['action'],
	why: string
): FailureSort => ({ rule, kind, action, why });

const said = ({ stages, report }: FailureFacts) =>
	[stages.at(-1)?.detail ?? '', ...(report?.failures.map((row) => row.seen) ?? [])].join('\n');

const emptySlots = ({ report }: FailureFacts) =>
	Boolean(report?.failures.length) && report!.failures.every((row) => row.check === 'slot');

/** A fault of the tester or the host, if the evidence shows one. */
function testerFault(facts: FailureFacts, turns: number): FailureSort | undefined {
	const words = said(facts);
	const rule = turns ? 'Spent 3' : 'Spent 8';
	if (hostTrouble.test(words))
		return sort(rule, 'host', 'rejudge', 'the host lost the worker or browser');
	if (testerTrouble.test(words))
		return sort('Spent 3', 'tester', 'rejudge', 'the tester or its computer could not judge');
	if (emptySlots(facts))
		return sort('Spent 3', 'tester', 'rejudge', 'only an empty slot failed, a tester fault');
	if (turns && facts.stages.at(-1)?.stage === 'code')
		return sort('Spent 3', 'tester', 'rejudge', 'no tester stage judged the worker');
	return undefined;
}

/** Spent 8: a part no coder ever wrote is a reuse question or a plan fault. */
function neverCoded({ stages }: FailureFacts): FailureSort {
	if (stages.some((row) => row.cause === 'differs'))
		return sort('Spent 8', 'reuse', 'variant-request', 'the existing component differs here');
	if (stages.at(-1)?.stage === 'contracts')
		return sort('Spent 8', 'plan', 'escalate', 'the plan stopped it before any coder turn');
	return sort('Spent 8', 'unsorted', 'escalate', 'it failed with no coder turn and no known cause');
}

/** Spent 4: only rows a picture can argue about, which no eye has judged yet. */
function visualOnly({ report, candidate }: FailureFacts) {
	if (!candidate || !report?.failures.length || report.eye) return false;
	return report.failures.every((row) => visualChecks.has(row.check));
}

/** Spent 5: the rows judged belong to another part, or the design could not be read for them. */
function contractFault(facts: FailureFacts) {
	const failures = facts.report?.failures ?? [];
	if (failures.length && failures.every((row) => row.check === 'compose'))
		return 'the rows were judged outside the shared component that owns them';
	if (said(facts).toLowerCase().includes(unreadSeen.toLowerCase()))
		return 'the design could not be read for its rows';
	return undefined;
}

const firstRow = /^judge [0-9a-f]+: (\S+) expected/;

/** Spent 6: two judged turns that failed on different rows, or more than one kind of control. */
function tooMuch({ stages, controls }: FailureFacts) {
	if (controls.length > 1) return `it holds ${controls.join(' and ')} controls`;
	const rows = stages
		.filter((row) => row.stage === 'tester' && row.result === 'fail')
		.flatMap((row) => firstRow.exec(row.detail)?.[1] ?? []);
	if (rows.length > 1 && rows.at(-1) !== rows.at(-2))
		return `its turns failed on different rows (${rows.at(-2)}, then ${rows.at(-1)})`;
	return undefined;
}

const unextended = ({ kind, stages }: FailureFacts) =>
	kind === 'component' && stages.some((row) => row.cause === 'differs');

function coded(facts: FailureFacts, turns: number, freeUsed: boolean): FailureSort {
	if (!freeUsed && visualOnly(facts))
		return sort('Spent 4', 'visual', 'adopt', 'only visual rows failed and no eye judged them');
	const contract = contractFault(facts);
	if (contract) return sort('Spent 5', 'contract', 'escalate', contract);
	if (unextended(facts))
		return sort(
			'Spent 8',
			'reuse',
			'variant-request',
			'the differing shared component could not be extended additively'
		);
	const judged = facts.stages.at(-1)?.stage === 'tester';
	if (turns < 2 || !judged)
		return sort('Spent 2', 'unsorted', 'escalate', 'no Spent rule names this failure');
	const oversized = tooMuch(facts);
	if (oversized) return sort('Spent 6', 'oversized', 'split', oversized);
	return sort('Spent 7', 'real', 'escalate', 'real rows still fail after both coder turns');
}

function rejudgeSpent(facts: FailureFacts, fault: FailureSort): FailureSort {
	if (unextended(facts) && facts.stages.at(-1)?.stage === 'code')
		return sort(
			'Spent 8',
			'reuse',
			'variant-request',
			'the differing shared component could not be extended additively'
		);
	return { ...fault, action: 'escalate', why: `${fault.why}; the free rejudge did not clear it` };
}

/**
 * Pure: the kind of a failed part's last verdict and what the build does about it, by the Spent
 * rules in their order: the first kind that fits decides. A part gets one free rejudge; once it
 * is used, a tester fault that stays is escalated and visual rows go on to the next kind.
 */
export function sortFailure(facts: FailureFacts, freeUsed = false): FailureSort {
	const turns = turnsSpent(facts);
	const fault = testerFault(facts, turns);
	if (fault) return freeUsed ? rejudgeSpent(facts, fault) : fault;
	const lastCause = facts.stages.at(-1)?.cause;
	if (lastCause === 'differs')
		return sort('Spent 8', 'reuse', 'variant-request', 'the existing component differs here');
	if (lastCause === 'compat')
		return sort(
			'Spent 8',
			'reuse',
			'variant-request',
			'the existing component cannot change without breaking a user'
		);
	return turns === 0 ? neverCoded(facts) : coded(facts, turns, freeUsed);
}
