// @harness-uid u_h2cj5iwl23
import type { z } from 'zod';
import { callGate } from './callGate';
import { probeFixture, type FixtureProbe } from './fixtureProbe';
import { checkWriterPrompt, outlineNote } from './modelPrompts';
import { completeAssertionRow, outlineChangesSchema } from './pipelineSchemas';
import type { Draft, PipelineRun, WriterWork } from './pipeline.types';
import { fixtureBody } from './stepFixture';

type Row = z.infer<typeof completeAssertionRow>;
type Listed = z.infer<typeof outlineChangesSchema>['changes'][number]['draft'];

/** The contract stage in small calls: on with HARNESS_CONTRACT_SMALL=1, for one module with source bindings. */
export function smallWriteEnabled(batch: WriterWork[]): boolean {
	return (
		process.env.HARNESS_CONTRACT_SMALL === '1' && batch.length === 1 && !!batch[0].sourceBindings
	);
}

/** Sonnet output is served at a fixed total rate: too many small calls at once all go silent and time out. */
const rowCall = callGate(Number(process.env.HARNESS_CONTRACT_CALLS ?? 12));

const tries = () => Math.max(1, Number(process.env.HARNESS_CONTRACT_CHECK_TRIES ?? 3));

/** What code can tell about one written row without the rest of the contract. */
export function rowProblem(row: Row): string | undefined {
	if (row.evidence.lane !== 'browser') return undefined;
	if (!row.fixture) return 'A browser row needs its fixture data; fixture is null.';
	if (!fixtureBody(row.fixture))
		return 'The fixture data cannot be turned into a test: props and each returns/resolves value must be JSON text, and every action and element check needs a role, a name or a selector.';
	const expected = row.fixture.checks.map((check) => check.expect);
	const missing = row.evidence.values.filter((value) => !expected.includes(value));
	return missing.length
		? 'Each value in evidence.values must be the expect of one fixture check. Not expected by any check: ' +
				JSON.stringify(missing)
		: undefined;
}

/**
 * One call lists the states, behaviour and the rows to prove. Then one call per row writes that
 * row as data, and code checks it as it arrives: a browser row is mounted and run for real, and
 * only a row that fails is asked again.
 */
export async function smallWrite(
	work: WriterWork,
	prompt: string,
	run: PipelineRun,
	probe: FixtureProbe = probeFixture
): Promise<Draft> {
	const { unit, effort } = work;
	const first = await run.call('write', outlineChangesSchema, prompt + outlineNote, unit.id, {
		unitCount: 1,
		effort
	});
	const listed = first.changes[0]?.draft;
	if (!listed) throw new Error('The outline call returned no draft for ' + unit.id);
	run.record({ event: 'outline-written', unit: unit.id, rows: listed.exampleTests.length });
	const rows = await Promise.all(
		listed.exampleTests.map((row) => writeRow(work, listed, row, run, probe))
	);
	return { ...listed, exampleTests: rows } as Draft;
}

async function writeRow(
	work: WriterWork,
	listed: Listed,
	outline: Listed['exampleTests'][number],
	run: PipelineRun,
	probe: FixtureProbe
): Promise<Row> {
	const { unit, effort } = work;
	const context = { row: outline, states: listed.states, behavior: listed.behavior };
	const sources = Object.keys(run.scope.sources.get(unit.id) ?? {});
	let row: Row | undefined;
	let problem: string | undefined;
	for (let attempt = 1; attempt <= tries(); attempt++) {
		const failed = row && problem ? { row, diagnostic: problem } : undefined;
		const written = await rowCall(() =>
			run.call(
				'write',
				completeAssertionRow,
				checkWriterPrompt(run.scope, work, context, failed),
				unit.id,
				{
					unitCount: 1,
					effort
				}
			)
		).catch((error: Error) => {
			// One slow or failed small call costs that call, never the module.
			run.record({
				event: 'check-call-failed',
				unit: unit.id,
				caseId: outline.caseId,
				attempt,
				reason: error.message.slice(0, 200)
			});
			return undefined;
		});
		if (!written) continue;
		const { caseId, state, kind, subject, title } = outline;
		row = { ...written, caseId, state, kind, subject, title };
		if (row.evidence.lane !== 'browser') row.fixture = null;
		problem =
			rowProblem(row) ??
			(row.fixture
				? await probe(structuredClone(row.fixture), {
						cwd: process.cwd(),
						unit: unit.id,
						caseId,
						sources,
						signal: AbortSignal.timeout(90_000)
					})
				: undefined);
		const event = { event: 'check-written', unit: unit.id, caseId, lane: row.evidence.lane };
		run.record({ ...event, attempt, ok: !problem, problem: problem?.slice(0, 400) });
		if (!problem) return row;
	}
	if (!row) throw new Error('No call returned the row ' + outline.caseId + ' of ' + unit.id);
	return row;
}
