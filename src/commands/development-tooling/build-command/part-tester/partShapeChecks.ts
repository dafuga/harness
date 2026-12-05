// @harness-uid u_kw7hf3onif
import type { ContractRow } from '../buildPartRows.types';
import type { LookSaid, SeenLook } from './partLook.types';
import { rowLabel } from './partOrder';

const asDesigned = 'as the design has it';
/** A control box is judged up to this size: a larger one follows its text, not a drawn shape. */
export const smallBox = 48;

/** A text is drawn about as large as the design draws it: within 2px, or 15 percent. */
export function sizeSaid(row: ContractRow, seen: SeenLook): LookSaid {
	const wanted = row.look?.size;
	if (!wanted || !seen.size) return undefined;
	if (Math.abs(seen.size - wanted) <= Math.max(2, wanted * 0.15)) return undefined;
	return [`${rowLabel(row)} in ${wanted}px text, ${asDesigned}`, `${seen.size}px text`];
}

/** A text the design draws on one line is not wrapped in the build. */
export function linesSaid(row: ContractRow, seen: SeenLook): LookSaid {
	if (row.look?.lines !== 1 || !seen.lines || seen.lines < 2) return undefined;
	return [`${rowLabel(row)} on one line, ${asDesigned}`, `wrapped onto ${seen.lines} lines`];
}

/** A small box the design draws for a control, such as a tick box, keeps its width and height. */
export function shapeSaid(row: ContractRow, seen: SeenLook): LookSaid {
	const wanted = row.look?.shape;
	if (!wanted || !seen.shape || Math.max(wanted.width, wanted.height) > smallBox) return undefined;
	const near = (side: number, drawn: number) => Math.abs(drawn - side) <= Math.max(3, side * 0.2);
	if (near(wanted.width, seen.shape.width) && near(wanted.height, seen.shape.height))
		return undefined;
	return [
		`${rowLabel(row)} drawn as a ${wanted.width}x${wanted.height}px box, ${asDesigned}`,
		`a ${seen.shape.width}x${seen.shape.height}px box`
	];
}
