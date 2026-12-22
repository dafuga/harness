// @harness-uid u_rst3nq8kwm
export interface SheetShot {
	width: number;
	height: number;
	path: string;
	/** Include everything below the viewport; off for a fixed artboard. */
	fullPage: boolean;
}

export interface SheetElement {
	tag: string;
	id: string;
	className: string;
}

export interface RenderedShot {
	path: string;
	/** Present when `measure` is `scroll-width`. */
	scrollWidth?: number;
	/** The visible elements under body; present when `measure` is `elements`. */
	elements?: SheetElement[];
}

export interface RenderSheetSettings {
	measure: 'none' | 'scroll-width' | 'elements';
}

/** The part of a browser the module drives; Playwright's browser fits it. */
export interface SheetBrowser {
	newContext(options: {
		viewport: { width: number; height: number };
		deviceScaleFactor: 1;
		javaScriptEnabled: false;
	}): Promise<SheetContext>;
	close(): Promise<unknown>;
}

export interface SheetContext {
	route(url: string, handler: (route: { abort(): Promise<unknown> }) => unknown): Promise<unknown>;
	newPage(): Promise<SheetPage>;
	close(): Promise<unknown>;
}

export interface SheetPage {
	setContent(html: string, options: { waitUntil: 'load' }): Promise<unknown>;
	screenshot(options: {
		path: string;
		fullPage: boolean;
		animations: 'disabled';
	}): Promise<unknown>;
	evaluate(expression: string): Promise<unknown>;
}

export interface RenderSheetRequest {
	launch: () => Promise<SheetBrowser>;
	html: string;
	shots: readonly SheetShot[];
}
