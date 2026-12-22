import type { PictureWindow } from './partPicture.types';

/**
 * Run inside the page. Each function is sent to the browser on its own, so it declares whatever it
 * needs within itself.
 */

/** Notes what would show if laid over the part: text, pictures, fills, borders and shadows. */
export function markPainted(part: Element) {
	const view = part.ownerDocument.defaultView! as PictureWindow;
	const media = 'svg, img, canvas, video, iframe, input, select, textarea';
	const faded = (el: Element) => {
		for (let at: Element | null = el; at; at = at.parentElement)
			if (view.getComputedStyle(at).opacity === '0') return true;
		return false;
	};
	const draws = (el: Element) => {
		const style = view.getComputedStyle(el);
		if (style.visibility === 'hidden') return false;
		const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
		const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderLeftWidth);
		const fill = !/^(transparent|rgba\(.*, 0\))$/.test(style.backgroundColor);
		const image = style.backgroundImage !== 'none' || style.boxShadow !== 'none';
		return Boolean(el.closest(media)) || text || border > 0 || fill || image;
	};
	const all = [...part.ownerDocument.querySelectorAll('*')];
	view.harnessPainted = new Set(all.filter((el) => draws(el) && !faded(el)));
}

/** Notes what is stacked above the part. What lies under it only shows through its corners. */
export function findOver(part: Element) {
	const view = part.ownerDocument.defaultView! as PictureWindow;
	const box = part.getBoundingClientRect();
	const steps = (from: number, to: number) => {
		const count = Math.max(2, Math.ceil((to - from) / 6));
		return Array.from({ length: count + 1 }, (_, i) => from + 1 + ((to - from - 2) * i) / count);
	};
	view.harnessOver = new Set();
	for (const y of steps(box.top, box.bottom))
		for (const x of steps(box.left, box.right)) {
			const stack = part.ownerDocument.elementsFromPoint(x, y);
			const own = stack.findIndex((el) => part.contains(el));
			const above = stack.slice(0, Math.max(own, 0));
			const hit = above.find((el) => !el.contains(part) && view.harnessPainted!.has(el));
			if (hit) view.harnessOver.add(hit);
		}
}

/** Hides each bar, button or message laid over the page, and names whatever is not one. */
export function hideFloating(part: Element): { names: string[]; hidden: number } {
	const view = part.ownerDocument.defaultView! as PictureWindow;
	// Fixed, sticky, a raised layer or a loose button.
	const floating = (el: Element) => {
		for (let at: Element | null = el; at && !at.contains(part); at = at.parentElement) {
			const { position, zIndex } = view.getComputedStyle(at);
			const raised = zIndex !== 'auto' || at.tagName === 'BUTTON';
			if (/^(fixed|sticky)$/.test(position) || (position === 'absolute' && raised))
				return at as HTMLElement;
		}
		return null;
	};
	const names = new Set<string>();
	const floats = new Set<HTMLElement>();
	let redrawn = 0;
	for (const hit of view.harnessOver!) {
		// Replaced since it was found: look again rather than judge a node that is gone.
		if (!hit.isConnected) {
			redrawn++;
			continue;
		}
		const float = floating(hit);
		if (float) floats.add(float);
		else {
			const kind = hit.tagName.toLowerCase() + (hit.classList[0] ? '.' + hit.classList[0] : '');
			names.add(hit.id ? `#${hit.id}` : kind);
		}
	}
	for (const float of floats) {
		// The page may show a layer again: hide it again, but remember the style it first had.
		if (!float.hasAttribute('data-picture-style'))
			float.setAttribute('data-picture-style', float.style.cssText);
		float.style.setProperty('opacity', '0', 'important');
		float.style.setProperty('transition', 'none', 'important');
	}
	return { names: [...names], hidden: floats.size + redrawn };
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

/** Scrolls the part into view. A browser stops on a whole pixel, which can leave a sliver behind. */
export function bringIntoView(part: Element) {
	part.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	const { bottom } = part.getBoundingClientRect();
	for (let at = part.parentElement; at; at = at.parentElement)
		if (at.scrollHeight > at.clientHeight && bottom > at.getBoundingClientRect().bottom)
			at.scrollTop += 1;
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
