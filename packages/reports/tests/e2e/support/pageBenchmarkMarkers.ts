/** Runs in the page: the name of each component marker drawn in the window, or anywhere. */
export function markersInView(whole: boolean): string[] {
	const clips = (value: string) =>
		value === 'hidden' || value === 'clip' || value === 'scroll' || value === 'auto';
	const clippedBox = (element: Element): DOMRect => {
		const raw = element.getBoundingClientRect();
		let left = raw.left;
		let top = raw.top;
		let right = raw.right;
		let bottom = raw.bottom;
		for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
			const style = getComputedStyle(ancestor);
			if (style.display === 'contents') continue;
			const clipX = clips(style.overflowX);
			const clipY = clips(style.overflowY);
			if (!clipX && !clipY) continue;
			const bounds = ancestor.getBoundingClientRect();
			if (clipX) {
				left = Math.max(left, bounds.left);
				right = Math.min(right, bounds.right);
			}
			if (clipY) {
				top = Math.max(top, bounds.top);
				bottom = Math.min(bottom, bounds.bottom);
			}
			if (right <= left || bottom <= top) return new DOMRect();
		}
		return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
	};
	const boxOf = (element: Element): DOMRect => {
		if (getComputedStyle(element).display !== 'contents') return clippedBox(element);
		// A marker that draws no box of its own stands for the boxes of what it holds.
		const parts = [...element.children].map(boxOf).filter((box) => box.width * box.height > 0);
		if (parts.length === 0) return new DOMRect();
		const left = Math.min(...parts.map((box) => box.left));
		const top = Math.min(...parts.map((box) => box.top));
		const right = Math.max(...parts.map((box) => box.right));
		const bottom = Math.max(...parts.map((box) => box.bottom));
		return new DOMRect(left, top, right - left, bottom - top);
	};
	// In the window: at least half of what of it could fit there is inside it, and it is not hidden.
	const drawn = (element: Element) => {
		const box = boxOf(element);
		const style = getComputedStyle(element);
		if (box.width * box.height === 0 || style.visibility === 'hidden' || style.opacity === '0')
			return false;
		const width = Math.max(0, Math.min(box.right, innerWidth) - Math.max(box.left, 0));
		const height = Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(box.top, 0));
		const fits = Math.min(box.width * box.height, innerWidth * innerHeight);
		return whole || width * height >= fits / 2;
	};
	const marked = [...document.querySelectorAll('[data-harness-component]')].filter(drawn);
	const names = marked.map((element) => element.getAttribute('data-harness-component') ?? '');
	return [...new Set(names)];
}
