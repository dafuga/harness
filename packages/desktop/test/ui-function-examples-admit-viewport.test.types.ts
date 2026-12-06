export type RectInit = { left: number; top: number; right: number; bottom: number };

export interface FakeElement {
	tagName: string;
	textContent: string;
	outerHTML: string;
	parentElement: FakeElement | null;
	rect: RectInit;
	style: Record<string, string>;
	attrs: Record<string, string>;
	getBoundingClientRect(): RectInit;
	getAttribute(name: string): string | null;
}
