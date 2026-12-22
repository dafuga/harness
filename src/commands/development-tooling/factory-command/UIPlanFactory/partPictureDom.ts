/**
 * Run inside the page. Each function is sent to the browser on its own, so it declares whatever it
 * needs within itself.
 */

/** Hides floating elements drawn over the part and names whatever else is still over it. */
export function clearOver(part: Element): string[] {
	const doc = part.ownerDocument;
	const view = doc.defaultView!;
	const name = (el: Element) =>
		el.id
			? `#${el.id}`
			: `${el.tagName.toLowerCase()}${el.classList[0] ? '.' + el.classList[0] : ''}`;
	const paints = (el: Element) => {
		for (let at: Element | null = el; at; at = at.parentElement)
			if (view.getComputedStyle(at).opacity === '0') return false;
		const style = view.getComputedStyle(el);
		if (style.visibility === 'hidden') return false;
		if (el.closest('svg, img, canvas, video, iframe, input, select, textarea')) return true;
		if ([...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim()))
			return true;
		return (
			!/^(transparent|rgba\(.*, 0\))$/.test(style.backgroundColor) ||
			style.backgroundImage !== 'none' ||
			style.boxShadow !== 'none' ||
			parseFloat(style.borderTopWidth) + parseFloat(style.borderLeftWidth) > 0
		);
	};
	const floating = (el: Element) => {
		for (let at: Element | null = el; at && !at.contains(part); at = at.parentElement)
			if (/^(fixed|sticky)$/.test(view.getComputedStyle(at).position)) return at as HTMLElement;
		return null;
	};
	const found = new Set<string>();
	const box = part.getBoundingClientRect();
	const steps = (from: number, to: number) => {
		const count = Math.max(2, Math.ceil((to - from) / 6));
		return Array.from({ length: count + 1 }, (_, i) => from + 1 + ((to - from - 2) * i) / count);
	};
	const over = (x: number, y: number) =>
		doc.elementsFromPoint(x, y).find((el) => part.contains(el) || el.contains(part) || paints(el));
	for (const y of steps(box.top, box.bottom))
		for (const x of steps(box.left, box.right)) {
			for (let hit = over(x, y); hit; hit = over(x, y)) {
				if (part.contains(hit) || hit.contains(part)) break;
				const float = floating(hit);
				if (!float || float.hasAttribute('data-picture-style')) {
					found.add(name(hit));
					break;
				}
				float.setAttribute('data-picture-style', float.style.cssText);
				float.style.setProperty('opacity', '0', 'important');
				float.style.setProperty('transition', 'none', 'important');
			}
		}
	return [...found];
}

/** What cuts the part off: the window, or a box around it that hides its overflow. */
export function cutOff(part: Element): string[] {
	const view = part.ownerDocument.defaultView!;
	const box = part.getBoundingClientRect();
	const found: string[] = [];
	const past = (edge: DOMRect, x: boolean, y: boolean) =>
		(x && (box.left < edge.left - 1 || box.right > edge.right + 1)) ||
		(y && (box.top < edge.top - 1 || box.bottom > edge.bottom + 1));
	if (past(new DOMRect(0, 0, view.innerWidth, view.innerHeight), true, true))
		found.push('it is cut off by the window');
	const root = part.ownerDocument.body;
	for (let at = part.parentElement; at && at !== root; at = at.parentElement) {
		const style = view.getComputedStyle(at);
		const x = style.overflowX !== 'visible';
		const y = style.overflowY !== 'visible';
		if ((x || y) && past(at.getBoundingClientRect(), x, y))
			found.push(`it is cut off by ${at.id ? '#' + at.id : at.tagName.toLowerCase()}`);
	}
	return found;
}

/** How many more pixels of window height the part needs to be shown whole. */
export function missingHeight(part: Element): number {
	const view = part.ownerDocument.defaultView!;
	const height = part.getBoundingClientRect().height;
	let room = view.innerHeight;
	for (let at = part.parentElement; at && at !== part.ownerDocument.body; at = at.parentElement)
		if (view.getComputedStyle(at).overflowY !== 'visible' && at.clientHeight)
			room = Math.min(room, at.clientHeight);
	return Math.ceil(height - room);
}

export function restoreHidden() {
	for (const el of globalThis.document.querySelectorAll<HTMLElement>('[data-picture-style]')) {
		el.style.cssText = el.getAttribute('data-picture-style')!;
		el.removeAttribute('data-picture-style');
	}
}
