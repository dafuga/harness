// @harness-uid u_h2cj5iwl23
import { writeFile } from 'node:fs/promises';
import type { CaseEvidence } from './assertionOperands';
import type { StepOutcome } from './stepCase';

type Row = { arrange: string; call: string; assert: string; evidence?: CaseEvidence | null };
type Loaded = { input: { instructions: string }; file: string };

/**
 * Write every row the contract author corrected during the build back into the locked task input,
 * so the stored contract, the generated test header and the report all name the same row.
 */
export async function storeRevisions(loaded: Loaded, outcomes: StepOutcome[]) {
	const revised = outcomes.flatMap(({ name, ok, revised }, index) =>
		revised ? [{ name, index, ok, ...revised }] : []
	);
	if (!revised.length) return;
	const { input, file } = loaded;
	const cut = input.instructions.indexOf('\n') + 1;
	const details = JSON.parse(input.instructions.slice(cut)) as { exampleTests: Row[] };
	for (const { index, after } of revised) {
		const row = details.exampleTests[index];
		const { values, throws } = after;
		Object.assign(row, { arrange: after.arrange, call: after.call, assert: after.assert });
		if (row.evidence) row.evidence = { lane: row.evidence.lane, values, throws };
	}
	input.instructions = input.instructions.slice(0, cut) + JSON.stringify(details);
	await writeFile(file, JSON.stringify(input, null, 1));
	return revised.map(({ index: _index, ...row }) => row);
}

/** The result of a module that could not be built at all, in the shape of a built one. */
export function unbuilt(unit: string, why: string) {
	return {
		unit,
		why,
		rows: 0,
		stepPassed: 0,
		attempts: [] as number[],
		failed: [] as { name: string; diagnostic?: string; body: string }[],
		calls: 0,
		costUsd: 0,
		nativePass: false
	};
}
