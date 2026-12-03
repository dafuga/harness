// @harness-uid u_kw7hf3onif
import { hex } from './buildColourTokens';
import { contractBlock, unreadLookBlock } from './buildLookGate';
import type { JudgeNotes } from './buildLookGate.types';
import type { BuildRows, PartRows } from './buildPartRows.types';
import type { PlanPart } from './buildTask.types';

const left = 'not built in this run and not buildable until fixed';

/**
 * Pure: the parts a build of selected parts is gated on: the selected ones and every part they
 * are composed of, however deep, by the plan's "used by". All parts when nothing was selected.
 */
export function gatedParts(parts: Pick<PlanPart, 'name' | 'usedBy'>[], selected?: string[]) {
	const scope = new Set(selected ?? parts.map((part) => part.name));
	for (let size = -1; size !== scope.size; ) {
		size = scope.size;
		for (const part of parts) if (part.usedBy.some((user) => scope.has(user))) scope.add(part.name);
	}
	return scope;
}

/** One note for a gate: the parts left out with a defect, and what the defect is. */
const note = (gate: string, parts: PartRows[], why: string) =>
	parts.length ? [`${gate}: ${left}: ${parts.map((part) => part.part).join(', ')}: ${why}`] : [];

/**
 * Pure: what the gates would refuse in the parts a run leaves out, one plain note a gate, so
 * nobody reads a run of selected parts as a clean page.
 */
function outsideNotes(rest: PartRows[]): string[] {
	const unread = rest.filter((part) => part.unread);
	const bare = rest.filter((part) => !part.picture);
	const tokenless = rest.filter((part) => part.colours?.some((colour) => !colour.token));
	const colours = tokenless.flatMap((part) => part.colours ?? []).filter((colour) => !colour.token);
	const named = new Set(colours.map(({ use, colour }) => `${use} ${hex(colour)}`));
	const reasons = new Set(
		bare.map((part) => part.unpictured ?? 'the plan folder holds no picture')
	);
	return [
		...note('look', unread, unread[0]?.unread?.why ?? ''),
		...note('colours', tokenless, `no theme token has ${[...named].join(', ')}`),
		...note('pictures', bare, [...reasons].join('; '))
	];
}

/**
 * Pure: the refusal of the contract stage for the parts a build is gated on, and the notes on
 * the parts it leaves out. A defect in a part that is neither selected nor used by a selected
 * part does not stop the build: bottom-up, the small parts are built while a larger one waits.
 * A look that could not be read at all stops every build.
 */
export function contractGate(
	rows: Pick<BuildRows, 'parts' | 'look' | 'moved'>,
	plan: { name: string; main: PlanPart[]; shared: PlanPart[] },
	selected?: string[]
): { block?: string; said: JudgeNotes } {
	if (!selected) return { block: contractBlock(rows, plan.name), said: {} };
	const scope = gatedParts([...plan.main, ...plan.shared], selected);
	const gated = rows.parts.filter((part) => scope.has(part.part));
	// The first moved element of the page may lie outside the gated parts: each names its own.
	const block = contractBlock({ ...rows, parts: gated, moved: undefined }, plan.name);
	const rest = rows.parts.filter((part) => !scope.has(part.part));
	const notes = outsideNotes(rest);
	return { block, said: notes.length ? { notes } : {} };
}

/**
 * Pure: why no task may be queued from rows fixed earlier: a look that was not read in a part
 * the build is gated on. The same scope as the contract stage's gates: an unread part that is
 * neither selected nor used by a selected part waits, and does not refuse the others' tasks.
 */
export function storedRowsBlock(
	rows: Pick<BuildRows, 'parts' | 'look' | 'moved'>,
	plan: { name: string; main: PlanPart[]; shared: PlanPart[] },
	selected?: string[]
): string | undefined {
	if (!selected) return unreadLookBlock(rows, plan.name);
	const scope = gatedParts([...plan.main, ...plan.shared], selected);
	const parts = rows.parts.filter((part) => scope.has(part.part));
	return unreadLookBlock({ ...rows, parts, moved: undefined }, plan.name);
}
