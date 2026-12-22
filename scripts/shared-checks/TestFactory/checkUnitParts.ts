import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PartReceipt {
	head: string;
	tree: string;
	trial: boolean;
	passed: boolean;
	total: number;
	cached: number;
	rows: { id: string; error?: string }[];
	base?: string;
	shard?: { index: number; of: number; selected: string; count: number };
}
export type Verdict = 'passed' | 'failed' | 'no result';

/** @pure Why this part's receipt cannot speak for its part of the run, if it cannot. */
function unusable(part: PartReceipt | undefined, index: number, of: number, head: string) {
	if (!part) return 'no receipt: cancelled, timed out or crashed';
	if (part.head !== head || part.trial !== false) return 'its receipt is for another run';
	if (part.shard?.index !== index || part.shard.of !== of || !Array.isArray(part.rows))
		return 'its receipt is not for this part';
}

/**
 * @pure One receipt for the whole run. It passes only when every part has its own real pass over
 * the same selection; a part without a receipt is `no result`, never a pass and never skipped.
 */
export function joinParts(parts: (PartReceipt | undefined)[], head: string) {
	const problems: string[] = [];
	const usable: PartReceipt[] = [];
	let failed = false;
	parts.forEach((part, i) => {
		const name = `part ${i + 1}/${parts.length}`;
		const reason = unusable(part, i + 1, parts.length, head);
		if (reason) return problems.push(`${name}: no result, ${reason}`);
		usable.push(part!);
		if (part!.passed === true) return;
		failed = true;
		problems.push(`${name}: failed`);
	});
	const [first] = usable;
	const sum = (pick: (part: PartReceipt) => number) =>
		usable.reduce((total, part) => total + pick(part), 0);
	const same = usable.every(
		(part) => part.tree === first!.tree && part.shard!.selected === first!.shard!.selected
	);
	const whole = same && (!first || sum((part) => part.total) === first.shard!.count);
	const complete = usable.length === parts.length && parts.length > 0;
	if (complete && !whole) problems.push('the parts did not cover one same selection: no result');
	const verdict: Verdict = failed ? 'failed' : complete && whole ? 'passed' : 'no result';
	const receipt = first && {
		...first,
		shard: undefined,
		passed: verdict === 'passed',
		total: sum((part) => part.total),
		cached: sum((part) => part.cached),
		rows: usable.flatMap((part) => part.rows)
	};
	return { verdict, problems, receipt };
}

function readPart(folder: string, index: number): PartReceipt | undefined {
	try {
		return JSON.parse(readFileSync(join(folder, `units-part-${index}`, 'units.json'), 'utf8'));
	} catch {
		return undefined;
	}
}

/** `checkUnitParts.ts <folder> <parts> <head> <out>`: exits 0 only for a whole pass. */
function main([folder, count, head, out]: string[]) {
	const parts = Array.from({ length: Number(count) }, (_, i) => readPart(folder!, i + 1));
	const { verdict, problems, receipt } = joinParts(parts, head!);
	const total = receipt ? ` ${receipt.rows.length + receipt.cached} units reported.` : '';
	const text = [`Harness units: ${verdict.toUpperCase()}.${total}`, ...problems].join('\n');
	console.log(text);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
	if (verdict !== 'no result' && receipt) writeFileSync(out!, JSON.stringify(receipt));
	return verdict === 'passed' ? 0 : 1;
}
if (import.meta.main) process.exit(main(process.argv.slice(2)));
