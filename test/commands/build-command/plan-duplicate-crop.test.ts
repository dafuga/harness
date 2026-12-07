import { describe, expect, test } from 'vitest';
import { duplicatePictureFaults } from '../../../src/commands/development-tooling/build-command/duplicatePartPicture';
import {
	oneInstance,
	sharedCropFault
} from '../../../src/commands/development-tooling/build-command/sharedPartCrop';
import type {
	Elements,
	RenderedItem
} from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { PicturedPart } from '../../../src/commands/development-tooling/build-command/duplicatePartPicture.types';

type ItemSpec = {
	id: string;
	parent: string;
	tag: string;
	rect: RenderedItem['rect'];
	label?: string;
	text?: string;
	painted?: boolean;
};

const item = (s: ItemSpec): RenderedItem => ({
	id: s.id,
	parent: s.parent,
	tag: s.tag,
	role: '',
	label: s.label ?? '',
	text: s.text ?? '',
	size: `${s.rect.width}x${s.rect.height}`,
	rect: s.rect,
	painted: s.painted ?? false,
	trimmed: false
});

const part = (
	name: string,
	file: string,
	extra: Partial<PicturedPart> & Pick<PicturedPart, 'x' | 'y' | 'width' | 'height' | 'sha256'>
): PicturedPart => ({ name, file, ...extra });

/** VaultRequestsPage (xdbh7q, run-40rbPX): three clickable <button> rows directly inside a section. */
function vaultPendingRequestElements(): Elements {
	const row = (id: string, y: number, texts: [string, string, string]): Elements => [
		item({ id, parent: 'e64', tag: 'button', rect: { x: 400, y, width: 784, height: 64 } }),
		item({ id: id + 'a', parent: id, tag: 'span', rect: { x: 416, y: y + 12, width: 712, height: 40 } }),
		item({ id: id + 'b', parent: id + 'a', tag: 'span', rect: { x: 416, y: y + 12, width: 712, height: 16 }, text: texts[0] }),
		item({ id: id + 'c', parent: id + 'a', tag: 'span', rect: { x: 416, y: y + 32, width: 712, height: 16 }, text: texts[1] }),
		item({ id: id + 'd', parent: id, tag: 'span', rect: { x: 1144, y: y + 24, width: 24, height: 16 }, text: texts[2] })
	];
	return [
		item({ id: 'e64', parent: 'e50', tag: 'section', rect: { x: 400, y: 120, width: 784, height: 240 }, painted: true }),
		item({ id: 'e65', parent: 'e64', tag: 'div', rect: { x: 400, y: 120, width: 784, height: 48 } }),
		item({ id: 'e66', parent: 'e65', tag: 'h2', rect: { x: 416, y: 136, width: 112, height: 16 }, text: 'Pending requests' }),
		...row('e67', 168, ['Sign in to github.com', 'Atlas-Mac, verification code', '42s']),
		...row('e72', 232, ['Open AWS console', 'dcnuc3, approval only', '180s']),
		...row('e77', 296, ['Import 14 passwords from Chrome', 'Waiting for confirmation', '95s'])
	];
}

/** Single-item list/section: a zero-padding container wrapping one sole row/card. */
function singleItemListElements(): Elements {
	return [
		item({ id: 'e50', parent: '-', tag: 'main', rect: { x: 0, y: 0, width: 1200, height: 600 } }),
		item({ id: 'e53', parent: 'e50', tag: 'section', rect: { x: 24, y: 80, width: 1152, height: 72 }, label: 'Running browsers' }),
		item({ id: 'e54', parent: 'e53', tag: 'article', rect: { x: 24, y: 80, width: 1152, height: 72 }, text: 'openai.com - Sign in', painted: true })
	];
}

/** Two simple toolbar buttons side by side plus a third button in another section. */
function toolbarButtonElements(): Elements {
	return [
		item({ id: 'e1', parent: '-', tag: 'main', rect: { x: 0, y: 0, width: 800, height: 400 } }),
		item({ id: 'e2', parent: 'e1', tag: 'div', rect: { x: 20, y: 20, width: 300, height: 40 } }),
		item({ id: 'e3', parent: 'e2', tag: 'button', rect: { x: 20, y: 20, width: 80, height: 32 }, text: 'Save' }),
		item({ id: 'e4', parent: 'e2', tag: 'button', rect: { x: 112, y: 20, width: 80, height: 32 }, text: 'Cancel' }),
		item({ id: 'e5', parent: 'e1', tag: 'div', rect: { x: 20, y: 100, width: 300, height: 40 } }),
		item({ id: 'e6', parent: 'e5', tag: 'button', rect: { x: 20, y: 100, width: 80, height: 32 }, text: 'Add' })
	];
}

/** HubTrackerOverviewPage (4q4cw5, run-q6XRg3): <ul> holding 10 repeated <li> project cards. */
function hubTrackerOverviewElements(): Elements {
	const cards: [string, number, number, string, string][] = [
		['e62', 252, 134, 'H', 'Harness'], ['e68', 486, 134, 'F', 'Fluora'], ['e74', 720, 134, 'N', 'Nudge'],
		['e80', 955, 134, 'E', 'Elan'], ['e84', 1189, 134, 'A', 'Anchor'], ['e90', 252, 368, 'W', 'Wharf'],
		['e94', 486, 368, 'G', 'Greymass'], ['e98', 720, 368, 'V', 'Vault'], ['e102', 955, 368, 'T', 'Tracker'],
		['e106', 1189, 368, 'R', 'RNG']
	];
	return [
		item({ id: 'e51', parent: '-', tag: 'main', rect: { x: 0, y: 0, width: 1440, height: 600 } }),
		item({ id: 'e61', parent: 'e51', tag: 'ul', rect: { x: 220, y: 114, width: 1220, height: 473 } }),
		...cards.flatMap(([id, x, y, initial, title]) => [
			item({ id, parent: 'e61', tag: 'li', rect: { x, y, width: 219, height: 219 }, painted: true }),
			item({ id: id + 'a', parent: id, tag: 'span', rect: { x: x + 17, y: y + 17, width: 36, height: 36 }, text: initial, painted: true }),
			item({ id: id + 'b', parent: id, tag: 'span', rect: { x: x + 17, y: y + 72, width: 185, height: 20 }, text: title })
		])
	];
}

describe('oneInstance preserves joined sibling lists of clickable button rows', () => {
	test('VaultRequestsPage Pending request list keeps all three clickable <button> rows', () => {
		const elements = vaultPendingRequestElements();
		expect(
			oneInstance(elements, { name: 'Pending request list', ids: ['e67', 'e72', 'e77'], separate: false })
		).toEqual(['e67', 'e72', 'e77']);
		expect(oneInstance(elements, { ids: ['e67', 'e72', 'e77'], separate: false })).toEqual([
			'e67',
			'e72',
			'e77'
		]);
	});

	test('still collapses scattered or side-by-side simple button controls to one instance', () => {
		const elements = toolbarButtonElements();
		expect(oneInstance(elements, { name: 'Action button', ids: ['e3', 'e6'] })).toEqual(['e3']);
		expect(oneInstance(elements, { name: 'Action button', ids: ['e3', 'e4'] })).toEqual(['e3']);
	});
});

describe('duplicatePictureFaults allows distinct separate crops and single-item containers', () => {
	test('PrivateBrowsersPage: distinct sha256 (separate:true vs contiguous container) is not a duplicate', () => {
		const box = { x: 256, y: 100, width: 1152, height: 248 };
		const parts = [
			part('Running browsers section', 'main-1.png', { ...box, sha256: 'a8faa6b7', ids: ['e53'] }),
			part('Browser session card', 'main-2.png', { ...box, sha256: '4d5eb0fa', ids: ['e54', 'e78', 'e103'] })
		];
		expect(duplicatePictureFaults(parts)).toEqual([]);
	});

	test('single-item shared list wrapping its sole child row is allowed when no repeated siblings exist', () => {
		const box = { x: 24, y: 80, width: 1152, height: 72, sha256: 'same-hash' };
		const parts = [
			part('Session list', 'shared-0.png', { ...box, ids: ['e53'] }),
			part('Session row', 'shared-1.png', { ...box, usedBy: ['Session list'], ids: ['e54'] })
		];
		expect(duplicatePictureFaults(parts, singleItemListElements())).toEqual([]);
	});

	test('single-item main section wrapping its sole child card is allowed when no repeated siblings exist', () => {
		const box = { x: 24, y: 80, width: 1152, height: 72, sha256: 'same-hash' };
		const parts = [
			part('Running browsers section', 'main-1.png', { ...box, ids: ['e53'] }),
			part('Browser session card', 'main-2.png', { ...box, ids: ['e54'] })
		];
		expect(duplicatePictureFaults(parts, singleItemListElements())).toEqual([]);
	});

	test('multi-use shared wrapper frame (Card frame) sharing exact box of one wrapped main section is allowed, while single-use wrapper is rejected', () => {
		const box = { x: 422, y: 296, width: 596, height: 148, sha256: 'same-card' };
		expect(
			duplicatePictureFaults([
				part('Capacity status', 'main-0.png', box),
				part('Card frame', 'shared-0.png', { ...box, usedBy: ['Capacity status', 'Resource usage'] })
			])
		).toEqual([]);
		expect(
			duplicatePictureFaults([
				part('Health summary', 'main-0.png', box),
				part('Card frame', 'shared-0.png', { ...box, usedBy: ['Health summary'] })
			]).length
		).toBeGreaterThan(0);
	});
});

describe('duplicatePictureFaults still rejects genuine duplicate crops', () => {
	test('still refuses a multi-item shared list that mistakenly crops only one row', () => {
		const box = { x: 400, y: 168, width: 784, height: 64, sha256: 'same-hash', ids: ['e67'] };
		const parts = [
			part('Pending request list', 'shared-4.png', box),
			part('Pending request row', 'shared-5.png', { ...box, usedBy: ['Pending request list'] })
		];
		expect(duplicatePictureFaults(parts, vaultPendingRequestElements())).toEqual([
			{
				part: 'Pending request list',
				duplicateOf: 'Pending request row',
				reason:
					'Pending request list has the same picture as Pending request row: pick a container showing multiple items instead of a single item.'
			}
		]);
	});

	test('still refuses two unrelated main sections with identical box and sha256', () => {
		const box = { x: 24, y: 80, width: 1152, height: 72, sha256: 'same-hash' };
		const parts = [part('Section A', 'main-1.png', box), part('Section B', 'main-2.png', box)];
		expect(duplicatePictureFaults(parts)).toEqual([
			{
				part: 'Section B',
				duplicateOf: 'Section A',
				reason: 'Section B has the same picture as Section A: each part must picture its own element.'
			}
		]);
	});

	test('still refuses two main sections picking the exact same element id when elements are provided', () => {
		const box = { x: 24, y: 80, width: 1152, height: 72, sha256: 'same-hash', ids: ['e53'] };
		const parts = [part('Section A', 'main-1.png', box), part('Section B', 'main-2.png', box)];
		expect(duplicatePictureFaults(parts, singleItemListElements())).toEqual([
			{
				part: 'Section B',
				duplicateOf: 'Section A',
				reason: 'Section B has the same picture as Section A: each part must picture its own element.'
			}
		]);
	});
});

describe('4q4cw5 run-q6XRg3: shared list part must crop container with repeated children, not one child', () => {
	test('oneInstance expands a single repeated child pick on a shared list part to its container or repeated set', () => {
		const tracker = hubTrackerOverviewElements();
		expect(oneInstance(tracker, { name: 'Item list', ids: ['e80'] })).toEqual(['e61']);
		expect(oneInstance(vaultPendingRequestElements(), { name: 'Pending request list', ids: ['e67'] })).toEqual([
			'e67',
			'e72',
			'e77'
		]);
	});

	test('sharedCropFault allows a list container covering over half the board and rejects a single repeated child', () => {
		const tracker = hubTrackerOverviewElements();
		const board = { width: 1440, height: 600 };
		expect(
			sharedCropFault({ name: 'Item list', ids: ['e61'], width: 1220, height: 473 }, board, tracker)
		).toBeUndefined();
		expect(
			sharedCropFault({ name: 'Item list', ids: ['e80'], width: 219, height: 219 }, board, tracker)
		).toMatch(/Item list.*container|repeated/i);
	});

	test('duplicatePictureFaults flags Item list cropping sibling card e80 alongside Card frame e62 and Project list e61', () => {
		const tracker = hubTrackerOverviewElements();
		const parts = [
			part('Project list', 'main-2.png', { x: 220, y: 114, width: 1220, height: 473, sha256: 'grid', ids: ['e61'] }),
			part('Card frame', 'shared-2.png', { x: 252, y: 134, width: 219, height: 219, sha256: 'card-h', ids: ['e62'] }),
			part('Item list', 'shared-5.png', { x: 955, y: 134, width: 219, height: 219, sha256: 'card-e', ids: ['e80'] })
		];
		const faults = duplicatePictureFaults(parts, tracker);
		expect(faults.some((f) => f.part === 'Item list')).toBe(true);
	});
});
