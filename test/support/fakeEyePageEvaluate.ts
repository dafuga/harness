export interface FakeEyeEvaluateOptions {
	viewport: () => { width: number; height: number };
	rootText?: () => string;
	rootHeight?: number;
	h1s?: (partName: string) => Array<{ text: string; left: number; top: number; width: number; height: number }>;
	shell?: (arg: { shell?: boolean }) => boolean;
}

/** Shared fake Playwright `page.evaluate` responder for unit tests that stub DOM eye-check collectors. */
export function fakeEyePageEvaluate(
	fn: unknown,
	arg: unknown,
	opts: FakeEyeEvaluateOptions
): unknown {
	if (arg && typeof arg === 'object' && 'partName' in arg) {
		const typed = arg as { partName?: string; shell?: boolean };
		const vp = opts.viewport();
		const partName = String(typed.partName ?? '');
		const rh = opts.rootHeight ?? 80;
		return {
			isShell: opts.shell ? opts.shell(typed) : Boolean(typed.shell),
			viewport: vp,
			rootText: opts.rootText ? opts.rootText() : 'Example',
			rootRect: { left: 0, top: 0, right: vp.width, bottom: rh, width: vp.width, height: rh },
			firstContentTop: 0,
			h1s: opts.h1s ? opts.h1s(partName) : [],
			headings: [],
			cards: [],
			looseIconsOrButtons: 0,
			clippedTexts: [],
			countLabels: [],
			visibleItemCount: 1,
			sectionTexts: []
		};
	}
	if (typeof fn === 'function' && String(fn).includes('scrollCandidates')) {
		return { scrollCandidates: [], clipCandidates: [], undersizedPhoneButtons: [] };
	}
	return [];
}
