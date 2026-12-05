// @harness-uid u_kw7hf3onif
/** The screen sizes every approved page is planned and judged at. */
export type SizeName = 'desktop' | 'tablet' | 'phone';

/** A size narrower than the desktop one: it has an artboard of its own. */
export type NarrowSize = Exclude<SizeName, 'desktop'>;

/** The themes every approved page is planned and judged in. */
export type ThemeName = 'light' | 'dark';

/** Which saved plan run a design is read from, and the theme it is shown in. */
export interface ShownDesign {
	folder?: string;
	theme?: ThemeName;
}

/** The colours a design declares, and the theme its rows were read in. */
export interface DesignColours {
	design?: Record<string, string>;
	theme?: ThemeName;
}
