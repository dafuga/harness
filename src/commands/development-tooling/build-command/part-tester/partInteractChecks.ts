// @harness-uid u_kw7hf3onif
import type { ControlTrial, Said } from './partInteract.types';
import type { RowFailure } from './partTester.types';
import type { Edges } from './partVisibility.types';

/** How far a hovered control may drift in pixels before a person sees it move. */
const drift = 1;

const place = ([left, top, right, bottom]: Edges) =>
	`${Math.round(left)},${Math.round(top)} ${Math.round(right - left)}x${Math.round(bottom - top)}`;
const moved = (from: Edges, to: Edges) =>
	from.some((edge, side) => Math.abs(edge - to[side]) > drift);
const is = (trial: ControlTrial) => `${trial.role} "${trial.name}"`;

/** Pure: a hovered control that moved, or vanished. */
function hovering(trial: ControlTrial): Said[] {
	const { hover } = trial;
	if (!hover || !(hover.hidden || moved(hover.from, hover.to))) return [];
	const seen = hover.hidden
		? 'it is hidden when it is hovered'
		: `it moved from ${place(hover.from)} to ${place(hover.to)}`;
	return [{ expected: `${is(trial)} stays where it is when it is hovered`, seen }];
}

/** Pure: a focused control whose picture shows no focus. */
function focusing(trial: ControlTrial): Said[] {
	if (!trial.focus || trial.focus.changed) return [];
	const expected = `${is(trial)} shows where the keyboard focus is`;
	return [{ expected, seen: 'it looks the same focused as not focused' }];
}

/** The roles whose selected one is one of a group by what it is: a click leaves it selected. */
const oneOfMany = /^(radio|tab)$/;

/** Pure: the selected option of a one-of-many control, which stays selected when it is clicked. */
function chosen({ role, peers = [], click }: ControlTrial): boolean {
	if (click?.before !== 'true') return false;
	if (oneOfMany.test(role)) return true;
	return role === 'button' && peers.length > 0 && peers.every((state) => state === 'false');
}

/**
 * Pure: a disabled control that answered a click, or a control with a state that kept it. The
 * selected option of a one-of-many control is not asked to change.
 */
function clicking(trial: ControlTrial): Said[] {
	const { click } = trial;
	if (!click) return [];
	const flipped = click.before !== click.after;
	if (trial.disabled) {
		if (!flipped && !click.changed) return [];
		const seen = flipped
			? `its state went from "${click.before}" to "${click.after}" after a click`
			: 'its picture changed after a click';
		return [{ expected: `disabled ${is(trial)} stays as it is when it is clicked`, seen }];
	}
	if (!trial.stateful || flipped || click.changed || chosen(trial)) return [];
	return [
		{
			expected: `${is(trial)} changes its state when it is clicked`,
			seen: `its state stays "${click.before}" and its picture is the same after a click`
		}
	];
}

/** Pure: the failures of one control's trial: hovered, focused and clicked, as a person would. */
const oneTrial = (trial: ControlTrial): Said[] => [
	...hovering(trial),
	...focusing(trial),
	...clicking(trial)
];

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
