import {
	browserKeys,
	browserLimits,
	type RemoteBrowserInput,
	type RemoteBrowserKey,
	type RemoteBrowserSize
} from '../../../../../remote/src/index';

interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}
interface Point {
	clientX: number;
	clientY: number;
}

function place({ clientX, clientY }: Point, box: Box) {
	if (!box.width || !box.height) return null;
	const x = (clientX - box.left) / box.width;
	const y = (clientY - box.top) / box.height;
	return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
}

export function pointInput(point: Point, box: Box): RemoteBrowserInput | null {
	const at = place(point, box);
	return at && { type: 'tap', ...at };
}

export function wheelInput(
	event: Point & { deltaX: number; deltaY: number },
	box: Box
): RemoteBrowserInput | null {
	const at = place(event, box);
	const bound = (value: number) => Math.max(-5000, Math.min(5000, Math.round(value)));
	return at && { type: 'scroll', ...at, dx: bound(event.deltaX), dy: bound(event.deltaY) };
}

/** Real keys go to the page. Shortcuts stay with the person's own browser and computer. */
export function keyInput(
	event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'isComposing'>
): RemoteBrowserInput | null {
	if (event.ctrlKey || event.metaKey || event.isComposing) return null;
	if (event.key === 'Tab') return { type: 'key', key: event.shiftKey ? 'BackTab' : 'Tab' };
	if (browserKeys.includes(event.key as RemoteBrowserKey))
		return { type: 'key', key: event.key as RemoteBrowserKey };
	// A named key such as "F5" or "Shift" is longer than one character. An emoji is one character.
	return [...event.key].length === 1 ? { type: 'text', text: event.key } : null;
}

/** What the typing row and the longer panel take from the page once a person has control. */
function taken(width: number): number {
	if (width > 960) return 0;
	return width > 640 ? 84 : 150;
}

/** The size the page gets while this person has control, so it fills the space it is shown in. */
export function controlSize(
	width: number,
	page: Pick<HTMLElement, 'clientWidth' | 'clientHeight'>
): RemoteBrowserSize {
	const { minWidth, maxWidth, minHeight, maxHeight } = browserLimits;
	const fit = (value: number, low: number, high: number) =>
		Math.round(Math.max(low, Math.min(high, value)));
	return {
		width: fit(page.clientWidth, minWidth, maxWidth),
		height: fit(page.clientHeight - taken(width), minHeight, maxHeight)
	};
}
