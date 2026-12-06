// @harness-uid u_kw7hf3onif
import type { ControlTrial } from './partInteract.types';
import type { RowFailure } from './partTester.types';
import type { Edges } from './partVisibility.types';

/** How far a hovered control may drift in pixels before a person sees it move. */
const drift = 1;

const place = ([left, top, right, bottom]: Edges) =>
	`${Math.round(left)},${Math.round(top)} ${Math.round(right - left)}x${Math.round(bottom - top)}`;
const moved = (from: Edges, to: Edges) => from.some((edge, side) => Math.abs(edge - to[side]) > drift);
const is = (trial: ControlTrial) => `${trial.role} "${trial.name}"`;

/** Pure: the failures of one control's trial: hovered, focused and clicked, as a person would. */
function oneTrial(trial: ControlTrial): { expected: string; seen: string }[] {
	const { hover, focus, click } = trial;
	const found: { expected: string; seen: string }[] = [];
	const say = (expected: string, seen: string) => found.push({ expected, seen });
	if (hover && (hover.hidden || moved(hover.from, hover.to))) {
		const seen = hover.hidden
			? 'it is hidden when it is hovered'
			: `it moved from ${place(hover.from)} to ${place(hover.to)}`;
		say(`${is(trial)} stays where it is when it is hovered`, seen);
	}
	if (focus && !focus.changed)
		say(`${is(trial)} shows where the keyboard focus is`, 'it looks the same focused as not focused');
	if (!click) return found;
	const flipped = click.before !== click.after;
	if (trial.disabled && (flipped || click.changed)) {
		const seen = flipped
			? `its state went from "${click.before}" to "${click.after}" after a click`
			: 'its picture changed after a click';
		say(`disabled ${is(trial)} stays as it is when it is clicked`, seen);
	}
	if (!trial.disabled && trial.stateful && !flipped && !click.changed)
		say(
			`${is(trial)} changes its state when it is clicked`,
			`its state stays "${click.before}" and its picture is the same after a click`
		);
	return found;
}

/** Pure: every control that did not answer a hover, a focus or a click as its role says. */
export function interactFailures(
	rows: { id: string }[],
	trials: ControlTrial[],
	viewport: string
): RowFailure[] {
	return trials.flatMap((trial) =>
		oneTrial(trial).map((said) => ({
			...{ row: rows[trial.index]?.id ?? String(trial.index), check: 'interact' as const },
			...{ viewport, ...said }
		}))
	);
}

/** Pure: how many checks were made on one control. */
const checksOn = ({ hover, focus, click }: ControlTrial) =>
	[hover, focus, click].filter(Boolean).length;

/** Pure: what was tried, for the report's notes. */
export function interactNote(trials: ControlTrial[]): string {
	const checks = trials.reduce((sum, trial) => sum + checksOn(trial), 0);
	const controls = `${trials.length} control${trials.length === 1 ? '' : 's'}`;
	return `Interaction: ${controls} tried, ${checks} check${checks === 1 ? '' : 's'} made`;
}

/** Pure: the checks made on all trials, for the report. */
export const interactChecks = (trials: ControlTrial[]) =>
	trials.reduce((sum, trial) => sum + checksOn(trial), 0);
