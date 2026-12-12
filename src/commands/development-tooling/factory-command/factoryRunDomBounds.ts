// @harness-uid u_kw7hf3onif
/** Runs in the same fixed 1x viewport as the screenshot. No page code or external selectors. */
export function measureDomBounds() {
	const { document, innerWidth, innerHeight } = globalThis;
	const inside = (x: number, y: number, right: number, bottom: number) =>
		x >= 0 && y >= 0 && right <= innerWidth && bottom <= innerHeight;
	function selectorFor(node: Element) {
		let current: Element | null = node;
		let suffix = '';
		while (current && current !== document.body) {
			const parent: Element | null = current.parentElement;
			if (!parent) return '';
			const tag = current.localName;
			if (!/^[a-z][a-z0-9-]*$/.test(tag)) return '';
			const safe = (name: string) => /^[a-zA-Z_][\w-]*$/.test(name);
			const id = safe(current.id) ? '#' + current.id : '';
			const classes = Array.from(current.classList)
				.filter(safe)
				.map((c) => '.' + c)
				.join('');
			const base = tag + id + classes;
			const unique = (key: string) => {
				const hits = document.querySelectorAll(key);
				return hits.length === 1 && hits[0] === node;
			};
			if (unique(base + suffix)) return base + suffix;
			const index = Array.prototype.indexOf.call(parent.children, current) + 1;
			const exact = base + ':nth-child(' + index + ')' + suffix;
			if (unique(exact)) return exact;
			suffix = ' > ' + exact;
			current = parent;
		}
		return '';
	}
	const measured = [];
	for (const node of document.querySelectorAll('body *')) {
		if (!node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
		const rect = node.getBoundingClientRect();
		const x = Math.floor(rect.left);
		const y = Math.floor(rect.top);
		const right = Math.ceil(rect.right);
		const bottom = Math.ceil(rect.bottom);
		if (!inside(x, y, right, bottom)) continue;
		const width = right - x;
		const height = bottom - y;
		if (width < 1 || height < 1 || (width === innerWidth && height === innerHeight)) continue;
		const selector = selectorFor(node);
		if (selector) measured.push({ selector, x, y, width, height });
	}
	return measured;
}
