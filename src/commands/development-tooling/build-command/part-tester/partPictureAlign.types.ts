// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';

/** A place in a picture: the top left corner of a cut, in its pixels. */
export interface PicturePlace {
	x: number;
	y: number;
}

/** The cut of an artboard that holds a part whole, and the part's own box inside that cut. */
export interface OwnCut {
	clip: DesignBox;
	box: DesignBox;
}

/** The region of an artboard pictured around a plan's cut, and that cut's place inside it. */
export interface ReachClip {
	clip: DesignBox;
	at: PicturePlace;
}
