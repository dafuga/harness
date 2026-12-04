import { basename } from 'node:path';
import { describe, expect, test } from 'vitest';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';

type Props = Record<string, string>;
const at = { x: 253, y: 86, width: 183, height: 110 };
const text = (id: string, value: string) => ({ id, kind: 'text', value, box: at });
const line = (colour: string) => ({ width: 1, line: 'solid', colour });
const grey = 'rgb(210,214,220)';
const errorLine = 'rgb(222,180,183)';

/** The frame the design draws around the first tile of HubHomePage (plan run-xQ51Ok, e76). */
const frameStyle = (border = grey) => ({
	...{ id: 'e76', width: 182, height: 110, background: 'rgb(242,245,250)' },
	...{ border: line(border), radius: 10, padding: [16, 16, 16, 16] }
});
const content = [text('e77', 'Needs you'), text('e78', '3'), text('e79', 'Oldest waiting 40 min')];
const cardFrame = (border?: string) => ({
	...{ part: 'Card frame', box: at, picture: 'shared-0.png', rows: content },
	...{ style: frameStyle(border), surfaces: [{ id: 'e76', box: at, rows: ['e77', 'e78', 'e79'] }] }
});
/** The parts above it that this build makes and judges in full, as the build fixed their rows. */
const tiles = { part: 'Summary tiles', box: at, rows: [...content, text('e84', 'Blocked')] };
const statCard = { part: 'Stat card', box: at, rows: [text('e84', 'Blocked')] };

/** The existing CardFrame as the browser draws it empty: the grey border, 30 pixels tall. */
const builtFrame = {
	...{ width: 183, height: 30, background: 'rgb(242,245,250)' },
	...{ border: line(grey), radius: 10, padding: [16, 16, 16, 16] }
};
/** The existing StatusChip with its own example text: a pill as wide as that text. */
const chipStyle = { background: 'rgb(254,243,199)', radius: 'pill', padding: [6, 12, 6, 12] };
const statusChip = {
	...{ part: 'Status chip', box: { ...at, width: 160, height: 31 }, picture: 'shared-4.png' },
	...{ rows: [text('e59', 'Laptop overloaded')] },
	style: { id: 'e55', width: 160, height: 31, ...chipStyle }
};
const topBar = { part: 'Top bar status chips', box: at, rows: [text('e59', 'Laptop overloaded')] };

interface Built {
	example?: Props;
	examples?: Record<string, Props>;
	root: object;
}

/**
 * The tester over a component whose render it is told: no browser and no project. The component
 * shows the values of the props it is given; its root is drawn as `root` says.
 */
async function judged(rows: object, built: Built, more: object = {}) {
	const looks: string[] = [];
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({
			...{ example: built.example, examples: built.examples },
			html: (props: Props) => ({ head: '', body: `<i>${Object.values(props).join('</i><i>')}</i>` })
		}),
		snippet: (html: string) => html,
		styles: async () => ''
	};
	const shows = (html: string, value: string) => html.includes(`<i>${value}</i>`);
	const page = {
		look: async (look: {
			html: string;
			rows: { value: string }[];
			values: string[];
			shot: string;
		}) => {
			looks.push(basename(look.shot));
			return {
				rows: look.rows.map((row) =>
					shows(look.html, row.value)
						? { ok: true, seen: 'visible', count: 1, edges: [0, 0, 60, 20] }
						: { ok: false, seen: 'not in the page', count: 0, edges: null }
				),
				values: look.values.map((value) => (shows(look.html, value) ? 'text' : '')),
				...{ built: [0, 0, 183, 30], root: built.root, texts: [] }
			};
		}
	};
	const picture = { crop: '/no/such/plan/shared-0.png', must: true };
	const input = {
		...{ repo: '.', kind: 'component', target: 'CardFrame.svelte', rows, out: '.', stem: 'part' },
		...{ picture, pageName: 'HubHomePage', look: undefined, ...more }
	};
	const report = await judgePart(input as never, { renderer, page } as unknown as PartTools);
	const failures = report.failures.map(({ row, check, expected, seen }) => [
		...[row, check],
		...[expected, seen]
	]);
	return { verdict: report.verdict, failures, notes: report.notes, looks, rows: report.rows };
}

const reused = { reused: [statCard, tiles] };

describe('a component reused as it is, judged on its own rows', () => {
	test('(a) a frame whose only difference is the content the page puts in it passes', async () => {
		const frame = await judged(cardFrame(), { example: {}, root: builtFrame }, reused);
		expect(frame).toMatchObject({ verdict: 'pass', failures: [], rows: 0 });
		expect(frame.notes).toEqual([
			'Reused as it is from the shared component list, so judged on its own rows only: the style of e76 (background, border, corners, padding and text; not its size).',
			'Left to the part that composes it and is judged in full with this page\'s content (Summary tiles): 3 content rows (e77 text "Needs you", e78 text "3", e79 text "Oldest waiting 40 min"), the size that follows from them (182x110 in the design) and the picture against shared-0.png.',
			'No example props: the swap render was not run.'
		]);
		// No picture of the design crop is taken or read: nothing is there for an eye review.
		expect(frame.looks).toEqual(['part.example-1440x900.png']);
	});

	test('(b) a frame the design draws in another border still differs, on that alone', async () => {
		const frame = await judged(cardFrame(errorLine), { example: {}, root: builtFrame }, reused);
		expect(frame.verdict).toBe('fail');
		expect(frame.failures).toEqual([
			[
				...['e76', 'style'],
				`border 1px solid ${errorLine}, as the design draws this part (e76)`,
				`border 1px solid ${grey}`
			]
		]);
		expect(frame.notes[1]).toContain('Left to the part that composes it');
	});

	test('(c) a component with a text prop passes on another text and the width that follows', async () => {
		const built = { example: { label: 'Online' }, root: { width: 84, height: 31, ...chipStyle } };
		const chip = await judged(statusChip, built, { reused: [topBar] });
		expect(chip).toMatchObject({ verdict: 'pass', failures: [] });
		expect(chip.notes[1]).toBe(
			'Left to the part that composes it and is judged in full with this page\'s content (Top bar status chips): 1 content row (e59 text "Laptop overloaded"), the size that follows from it (160x31 in the design) and the picture against shared-4.png.'
		);
		// Its own example text still comes from a prop: the swap render is run as before.
		expect(chip.looks).toEqual(['part.example-1440x900.png', 'part.swap-1440x900.png']);
		const square = { ...built, root: { ...built.root, radius: 4 } };
		expect((await judged(statusChip, square, { reused: [topBar] })).failures).toEqual([
			['e55', 'style', 'radius pill, as the design draws this part (e55)', 'radius 4px']
		]);
	});
});

describe('what a reused component is not held to is still held somewhere', () => {
	test('(d) a part built new is judged exactly as before: rows, size and picture', async () => {
		const frame = await judged(cardFrame(), { example: {}, root: builtFrame });
		expect(frame.verdict).toBe('fail');
		expect(frame.rows).toBe(3);
		expect(frame.failures.map(([row, check]) => `${row} ${check}`)).toEqual([
			...['shared-0.png picture', 'e77 example', 'e78 example', 'e79 example', 'e76 style']
		]);
		expect(frame.failures.at(-1)![2]).toBe('182x110px, as the design draws this part (e76)');
		expect(frame.notes.join(' ')).not.toContain('Reused as it is');
	});

	test('(e) the part that composes it still fails when the content in the frame is wrong', async () => {
		// The section holds the very rows the frame was not held to: its check is where they fail.
		const shown = {
			label: 'Needs you',
			count: '4',
			caption: 'Oldest waiting 40 min',
			next: 'Blocked'
		};
		const section = await judged(tiles, { example: shown, root: builtFrame });
		expect(section.verdict).toBe('fail');
		expect(section.failures).toContainEqual([
			...['e78', 'example'],
			...['text "3" visible to a person', 'not in the page']
		]);
	});

	test('(e) a content row no fully judged part holds is not left out: judged in full here', async () => {
		// Stat card is cropped at another tile: alone above the frame, it holds none of these rows.
		const alone = await judged(
			cardFrame(),
			{ example: {}, root: builtFrame },
			{ reused: [statCard] }
		);
		expect(alone.verdict).toBe('fail');
		expect(alone.failures.map(([row, check]) => `${row} ${check}`)).toEqual([
			...['shared-0.png picture', 'e77 example', 'e78 example', 'e79 example', 'e76 style']
		]);
		expect(alone.notes[0]).toBe(
			'Reused as it is, but judged in full here: no part that composes it and is judged in full holds e77 text "Needs you", e78 text "3", e79 text "Oldest waiting 40 min".'
		);
		const none = await judged(cardFrame(), { example: {}, root: builtFrame }, { reused: [] });
		expect(none.failures).toHaveLength(5);
	});
});

describe('a reused component with an example of this page', () => {
	test('a component that exports an example for this page is judged in full with it', async () => {
		const own = { label: 'Needs you', count: '3', caption: 'Oldest waiting 40 min' };
		const built = { example: {}, examples: { HubHomePage: own }, root: builtFrame };
		const frame = await judged(cardFrame(), built, reused);
		expect(frame.rows).toBe(3);
		// Its rows are seen with the page's example, and its size and picture are held as before.
		expect(frame.failures.map(([row, check]) => `${row} ${check}`)).toEqual([
			...['shared-0.png picture', 'e76 style']
		]);
		expect(frame.notes.join(' ')).not.toContain('Reused as it is');
	});
});
