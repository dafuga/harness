// @harness-uid u_slgmkerkay
import { z } from 'zod';
import type { BlameChoice, BlameInput, ChooseBlamedSettings } from './chooseBlamed.types';
import { moduleSettings } from './moduleSettings';

const schema = z.strictObject({ maxRounds: z.int().min(1), maxBlamed: z.int().min(1) });
const roundSchema = z.int().min(1);

/** Names nobody can be sent back for. A remark that blocks nothing may go without a name. */
function unknownNames({ results, findings, items }: BlameInput): string[] {
	const known = new Set(items.map((item) => item.id));
	const named = [
		...results,
		...findings.filter((finding) => finding.blocking || finding.id !== undefined)
	];
	return [...new Set(named.map(({ id }) => id ?? ''))].filter((id) => !known.has(id));
}

/** Everything held against one item: failed tests first, then what blocks in a review. */
function reasonsFor(id: string, { results, findings }: BlameInput): string[] {
	const failed = results
		.filter((result) => result.id === id && result.status !== 'passed')
		.map((result) => result.reason ?? 'Failed without a reason');
	const blocked = findings
		.filter((finding) => finding.id === id && finding.blocking)
		.map((finding) => finding.text);
	return [...new Set([...failed, ...blocked])];
}

/** From tests and reviews, say which items go back and why, or that it is over. */
export function chooseBlamed(settings: ChooseBlamedSettings) {
	const { maxRounds, maxBlamed } = moduleSettings('choose-blamed', schema, settings);
	const stop = (reason: Extract<BlameChoice, { action: 'stop' }>['reason'], items: string[]) =>
		({ action: 'stop', reason, items }) as const;
	return (input: BlameInput): BlameChoice => {
		const round = moduleSettings('choose-blamed round', roundSchema, input.round);
		const unknown = unknownNames(input);
		if (unknown.length) return stop('blamed-unknown', unknown);
		const tested = new Set(input.results.map((result) => result.id));
		const untested = input.items.filter((item) => !tested.has(item.id));
		if (untested.length || !input.items.length)
			return stop(
				'not-tested',
				untested.map((item) => item.id)
			);
		const blamed = input.items
			.map(({ id }) => ({ id, reasons: reasonsFor(id, input) }))
			.filter((item) => item.reasons.length);
		const ids = blamed.map((item) => item.id);
		if (!ids.length) return { action: 'done' };
		if (ids.length > maxBlamed) return stop('too-many', ids);
		if (round >= maxRounds) return stop('rounds-used', ids);
		const recheck = input.items.filter(
			(item) => !ids.includes(item.id) && item.dependsOn.some((id) => ids.includes(id))
		);
		return { action: 'again', items: blamed, recheck: recheck.map((item) => item.id) };
	};
}
