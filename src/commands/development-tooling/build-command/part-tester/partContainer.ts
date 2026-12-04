// @harness-uid u_kw7hf3onif
import type { BuildPartKind } from '../buildTask.types';
import { shellOf } from './partShell';
import type { PartJudgeInput, Viewport } from './partTester.types';

/**
 * Pure: the kind a part is judged as. A shared layout part is rendered and judged as the shared
 * component it is, and marked so that it is given the shell's extent.
 */
export const askedKind = (word = 'component') => ({
	kind: (word === 'layout' ? 'component' : word) as BuildPartKind,
	layout: word === 'layout'
});

/**
 * Pure: the style of the box a part is rendered in. A part the design crops is as wide as its
 * crop: always for a component, and at the design's size (`full`) for a section. A layout part
 * takes its extent from the shell around it, not from its content: one whose crop spans the
 * viewport's width (a top bar) fills that width as any block does, and one whose crop spans its
 * height (a sidebar) is given that height in a row, as an app shell stretches it; its other
 * side stays its own and is judged against the crop. A layout with a content slot is given the
 * box around itself and that slot.
 */
export function containerStyle(
	{ kind, rows, layout }: Pick<PartJudgeInput, 'kind' | 'rows' | 'layout'>,
	viewport: Viewport,
	full: boolean
): string {
	// A layout with a content slot is rendered as the shell around its own region and the slot.
	const box = shellOf({ rows, layout })?.around ?? rows.box;
	if (!box || !(kind === 'component' || full)) return '';
	const tall = layout && box.height >= viewport.height;
	return `width:${box.width}px` + (tall ? `;display:flex;height:${box.height}px` : '');
}
