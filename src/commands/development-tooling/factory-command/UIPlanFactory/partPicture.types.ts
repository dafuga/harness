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
