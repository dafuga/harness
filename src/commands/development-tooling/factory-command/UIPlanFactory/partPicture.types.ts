export interface PartCase {
	part: string;
	state: string;
	viewport: string;
}

/** What the in-page steps hand to each other through the window. */
export interface PictureWindow extends Window {
	harnessPainted?: Set<Element>;
	harnessOver?: Set<Element>;
}

/** The folders of pictures a layout check reads. */
export interface PictureSets {
	approved: string;
	next: string;
	blankApproved: string;
	/** A second take of the approved version, to tell what never holds still. */
	blankAgain: string;
	blankNext: string;
}

export interface MovedPicture {
	id: string;
	what: string;
	expected: boolean;
	unstable: boolean;
}
