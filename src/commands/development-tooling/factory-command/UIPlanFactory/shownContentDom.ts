/**
 * These run in the browser, one by one, so each uses nothing else from this file.
 * `markUnseen` goes first; the others skip what it marked.
 */

/** Marks what a person does not see. */
export function markUnseen(root: Element) {
	for (const el of [root, ...root.querySelectorAll('*')]) {
		const box = el.getBoundingClientRect();
		const style = globalThis.getComputedStyle(el);
		if (style.display === 'contents') continue;
		const hidden = style.visibility !== 'visible' || style.display === 'none';
		if (hidden || Number(style.opacity) === 0 || box.width <= 1 || box.height <= 1)
			el.setAttribute('data-unseen', '');
	}
}

export function unmarkUnseen(root: Element) {
	for (const el of [root, ...root.querySelectorAll('[data-unseen]')])
		el.removeAttribute('data-unseen');
}

/** Text in reading order, with what a field holds or asks for. */
export function readTexts(root: Element): string[] {
	const found: string[] = [];
	const silent = /^(?:checkbox|radio|hidden|password|range)$/;
	const held = (field: HTMLInputElement) =>
		silent.test(field.type) ? '' : field.value || field.placeholder;
	const visit = (node: Node) => {
		if (node.nodeType === 3) found.push(node.textContent ?? '');
		if (!(node instanceof Element) || node.matches('[data-unseen], svg, img')) return;
		if (node instanceof HTMLSelectElement) found.push(node.selectedOptions[0]?.text ?? '');
		else if (node.matches('input, textarea')) found.push(held(node as HTMLInputElement));
		else node.childNodes.forEach(visit);
	};
	visit(root);
	return found.map((text) => text.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Each picture by its text or file name, each icon by its name or as 'icon'. */
export function readPictures(root: Element) {
	const seen = (el: Element) => !el.closest('[data-unseen]');
	const all = (tag: string) => [
		...(root.matches(tag) ? [root] : []),
		...root.querySelectorAll(tag)
	];
	const file = (img: HTMLImageElement) =>
		img.currentSrc.startsWith('data:') ? '' : img.currentSrc.split(/[?#]/)[0].split('/').pop();
	const pictures = (all('img') as HTMLImageElement[])
		.filter(seen)
		.map((img) => img.alt.trim() || (file(img) ?? ''));
	const icons = all('svg')
		.filter(seen)
		.map((el) => el.getAttribute('aria-label') ?? el.querySelector('title')?.textContent ?? '');
	return {
		pictures: pictures.filter(Boolean),
		icons: icons.map((name) => name.trim() || 'icon')
	};
}

/** The rows of every repeated block. Words side by side in one line are no rows. */
export function readGroups(root: Element): string[][] {
	const groups: string[][] = [];
	const inline = /^(?:span|b|i|em|strong|small|code|br|path|g|option)$/i;
	for (const el of [root, ...root.querySelectorAll('*')]) {
		if (el.closest('[data-unseen], svg')) continue;
		const same = new Map<string, string[]>();
		for (const child of el.children) {
			if (child.matches('[data-unseen]') || inline.test(child.tagName)) continue;
			const mark = child.tagName + '.' + child.classList.item(0);
			const text = (child.textContent ?? '').replace(/\s+/g, ' ').trim();
			same.set(mark, [...(same.get(mark) ?? []), text]);
		}
		groups.push(...[...same.values()].filter((rows) => rows.length > 1));
	}
	return groups;
}

/** What is switched on, chosen or open, known by its label or else by its first text. */
export function readStates(root: Element) {
	const states: { name: string; on: string }[] = [];
	const label = (el: Element) => {
		const texts = el.ownerDocument.createTreeWalker(el, 4);
		let text = el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '';
		while (!text.trim() && texts.nextNode()) text = texts.currentNode.textContent ?? '';
		return text.replace(/\s+/g, ' ').trim();
	};
	const isOn = (value: string | null) => !!value && value !== 'false' && value !== 'mixed';
	for (const el of [root, ...root.querySelectorAll('*')]) {
		if (el.closest('[data-unseen]')) continue;
		for (const name of ['checked', 'selected', 'pressed', 'expanded', 'current']) {
			if (isOn(el.getAttribute('aria-' + name))) states.push({ name, on: label(el) });
		}
		const ticked = el instanceof HTMLInputElement && el.checked;
		if (ticked) states.push({ name: 'checked', on: label(el.closest('label') ?? el) });
	}
	return states;
}

/** The numbers a meter or progress bar shows. */
export function readValues(root: Element): number[] {
	const meters = 'progress[value], meter[value], [aria-valuenow]';
	return [...(root.matches(meters) ? [root] : []), ...root.querySelectorAll(meters)]
		.filter((el) => !el.closest('[data-unseen]'))
		.map((el) => Number(el.getAttribute('aria-valuenow') ?? el.getAttribute('value')))
		.filter(Number.isFinite);
}
