/** Shared `typeCheck` row data for the RunContext.types.ts type lane fixtures. */
export const RUN_CONTEXT_TYPES =
	'packages/desktop/src/models/development-tooling/RunContext.types.ts';

const PHASE_EVENT = { runId: 'r1', kind: 'status', phase: 'saving', detail: 'd' };

export function runContextCheck(
	type = 'RunEvent',
	value: unknown = PHASE_EVENT,
	read = [{ path: 'phase', equals: 'saving' as unknown }]
) {
	return { file: RUN_CONTEXT_TYPES, type, value, compiles: true, read };
}
