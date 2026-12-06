export type RectInit = { left: number; top: number; right: number; bottom: number };

export interface FakeElement {
	parentElement: FakeElement | null;
	children: FakeElement[];
	rect: RectInit;
	style: Record<string, string>;
	attrs: Record<string, string>;
	getBoundingClientRect(): { left: number; top: number; right: number; bottom: number };
	getAttribute(name: string): string | null;
}
