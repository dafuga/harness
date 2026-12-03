// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import type { Edges } from './partVisibility.types';

/**
 * The outline an icon draws: points along its shapes, x then y, in hundredths of the longer side
 * of the box around them. The box the icon is drawn in and the width of its line are left out.
 */
export type IconPoints = number[];

/** One icon as a page draws it. */
export interface IconLook {
	points: IconPoints;
	/** Its markup without classes, when short enough to be told. */
	mark?: string;
}

/** One icon a person can see in a built part or an artboard; no points when none could be read. */
export interface SeenIcon extends Partial<IconLook> {
	edges: Edges;
	/** An artboard only: the words drawn with it, such as the label of its tab. */
	by?: string;
}

/** An icon of the approved design that a part draws. */
export interface PartIcon extends IconLook {
	/** The design element, or `pi<n>` on the phone artboard. */
	id: string;
	box: DesignBox;
	/** The words the design draws with it. */
	by?: string;
}

/** Which of the design's tokens the build paints behind a row. */
export interface PaintSeen {
	/** The wanted tokens whose colour is the background of the row or of a box closely around it. */
	painted: string[];
	/** The wanted tokens the built project does not define: they cannot be judged. */
	unknown: string[];
	/** The background that is painted there, as the browser computes it. */
	ground?: string;
}
