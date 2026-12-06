export type RectInit = { left: number; top: number; right: number; bottom: number };

export interface FakeElement {
	parentElement: FakeElement | null;
	children: FakeElement[];
	rect: RectInit;
	style: Record<string, string>;
	getBoundingClientRect(): { left: number; top: number; right: number; bottom: number };
	matches(): boolean;
	querySelectorAll(): FakeElement[];
	querySelector(): FakeElement | null;
}
