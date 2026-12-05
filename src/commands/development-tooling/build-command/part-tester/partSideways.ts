// @harness-uid u_kw7hf3onif
/* global document, innerWidth */
/* In-page function, like partVisibility: bundled into one script and run inside Chromium. */

/** What a person would scroll sideways to: the document's width and what reaches furthest right. */
export function sideways(root: Element): { wide: number; over: string } {
	const wide = document.documentElement.scrollWidth;
	let far = innerWidth + 1;
	let over = '';
	for (const el of root.querySelectorAll('*')) {
		const { right, width, height } = el.getBoundingClientRect();
		// Of two that reach as far, the deeper one is named: it is the one a worker must fit.
		if (right < far || width < 1 || height < 1) continue;
		const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
		far = right;
		over = `${text ? `"${text}"` : `<${el.localName}>`} ends at x ${Math.round(right)}`;
	}
	return { wide, over };
}
