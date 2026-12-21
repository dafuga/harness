import type { CalloutBox } from './uiWiringViews.types';

export function queryDirectBoxes(
	root: Element,
	items: Array<{ kind: string; selector: string; prop: string }>
): Array<CalloutBox | null> {
	const doc = root.ownerDocument;
	const view = doc.defaultView!;
	return items.map((item) => {
		let el: Element | null = null;
		try {
			el = doc.querySelector(item.selector);
		} catch {
			el = null;
		}
		if (!el || el.getBoundingClientRect().width <= 0) {
			const attr = item.kind === 'field' ? 'data-field' : 'data-action';
			el = doc.querySelector(`[${attr}="${view.CSS.escape(item.prop)}"]`);
		}
		const r = el?.getBoundingClientRect();
		if (!r || r.width <= 0 || r.height <= 0) return null;
		return {
			x: Math.max(0, Math.round(r.left + view.scrollX)),
			y: Math.max(0, Math.round(r.top + view.scrollY)),
			width: Math.max(1, Math.round(r.width)),
			height: Math.max(1, Math.round(r.height))
		};
	});
}

export function collectVisibleCandidates(
	root: Element,
	selector: string
): Array<{ text: string; box: CalloutBox }> {
	const doc = root.ownerDocument;
	const view = doc.defaultView!;
	const out: Array<{ text: string; box: CalloutBox }> = [];
	for (const el of Array.from(doc.querySelectorAll(selector))) {
		const r = el.getBoundingClientRect();
		if (r.width <= 0 || r.height <= 0) continue;
		const text = (
			(el as HTMLElement).innerText ||
			(el.getAttribute('aria-label') ??
				el.getAttribute('title') ??
				el.getAttribute('placeholder') ??
				'')
		)
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, ' ')
			.trim();
		if (!text) continue;
		out.push({
			text,
			box: {
				x: Math.max(0, Math.round(r.left + view.scrollX)),
				y: Math.max(0, Math.round(r.top + view.scrollY)),
				width: Math.max(1, Math.round(r.width)),
				height: Math.max(1, Math.round(r.height))
			}
		});
	}
	return out;
}

export function matchCandidateByText(
	candidates: Array<{ text: string; box: CalloutBox }>,
	label: string,
	usedKeys: Set<string>
): CalloutBox | null {
	const needle = label
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
	if (!needle) return null;
	const hits = candidates
		.filter((c) => !usedKeys.has(`${c.box.x},${c.box.y},${c.box.width},${c.box.height}`))
		.filter((c) => c.text.includes(needle) || needle.includes(c.text))
		.sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
	const hit = hits[0];
	if (!hit) return null;
	usedKeys.add(`${hit.box.x},${hit.box.y},${hit.box.width},${hit.box.height}`);
	return hit.box;
}
