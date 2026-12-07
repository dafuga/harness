import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import type { DesignBox as Box } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import type { PartPicture } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { sectionsMeasure } from '../../../src/commands/development-tooling/build-command/part-tester/partSectionScore';
import {
	gridSections,
	planSections
} from '../../../src/commands/development-tooling/build-command/part-tester/partSections';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import { dab, flat, tones } from './partPictureDraw';

const fixtures = new URL('./fixtures/section-diff/', import.meta.url);

/** A kept tester picture of a real build, with the part's own box four pixels inside it. */
function kept(name: string, box: Box): PartPicture {
	return { ...pngPixels(readFileSync(fileURLToPath(new URL(name, fixtures)))), box };
}

/** The plan row of a part with one element: its box on the artboard is the part's own. */
const oneRow = (value: string, box: Box) =>
	({ box, rows: [{ id: 'e1', kind: 'control', value, box }] }) as Parameters<
		typeof planSections
	>[0];

/** A 300x120 card with a title bar, a body line and a button, drawn at 0,0. */
function card(change: { button?: boolean; shift?: number } = {}): PartPicture {
	const { button = true, shift = 0 } = change;
	const picture = flat(300, 120, tones.white);
	const box =
		(left: number, top: number, width: number, height: number) => (x: number, y: number) =>
			x >= left + shift && x < left + shift + width && y >= top && y < top + height;
	dab(picture, tones.ink, box(12, 12, 120, 14));
	dab(picture, tones.line, box(12, 50, 200, 10));
	if (button) dab(picture, tones.dark, box(200, 84, 88, 28));
	return { ...picture, box: { x: 0, y: 0, width: 300, height: 120 } };
}

const cardRows = {
	box: { x: 500, y: 300, width: 300, height: 120 },
	rows: [
		{ id: 'e1', kind: 'text', value: 'Backups', box: { x: 512, y: 312, width: 120, height: 14 } },
		{ id: 'e2', kind: 'text', value: 'Last run', box: { x: 512, y: 350, width: 200, height: 10 } },
		{ id: 'e3', kind: 'control', value: 'Run now', box: { x: 700, y: 384, width: 88, height: 28 } }
	]
} as Parameters<typeof planSections>[0];

describe('the sections of a part', () => {
	test('are the plan rows inside its box, with room, and the surround', () => {
		const { source, sections } = planSections(cardRows, { width: 300, height: 120 });
		expect(source).toBe('plan');
		expect(sections.map((section) => section.name)).toEqual([
			'Backups',
			'Last run',
			'Run now',
			'surround'
		]);
		expect(sections[2].box).toEqual({ x: 198, y: 82, width: 92, height: 32 });
		expect(sections[3].without).toHaveLength(3);
	});

	test('fall back to a fixed grid when the plan names no row inside the part', () => {
		const { source, sections } = planSections({ rows: [] }, { width: 300, height: 250 });
		expect(source).toBe('grid');
		expect(sections).toEqual(gridSections({ width: 300, height: 250 }));
		expect(sections.map((section) => section.name)).toContain('row 2, column 3');
		const area = sections.reduce((sum, { box }) => sum + box.width * box.height, 0);
		expect(area).toBe(300 * 250);
	});
});

describe('the section-level look of a built part', () => {
	const size = { width: 300, height: 120 };

	test('flags only the section that clearly differs', () => {
		const look = sectionsMeasure(card(), card({ button: false }), planSections(cardRows, size));
		expect(look.flagged).toEqual(['Run now']);
		expect(look.scores.find((score) => score.name === 'Backups')?.score).toBe(0);
	});

	test('does not count a two pixel offset', () => {
		const look = sectionsMeasure(card(), card({ shift: 2 }), planSections(cardRows, size));
		expect(look.flagged).toEqual([]);
	});

	test('names the grid cell that differs when the plan gives no sections', () => {
		const look = sectionsMeasure(card(), card({ button: false }), planSections({ rows: [] }, size));
		expect(look.source).toBe('grid');
		expect(look.flagged).toEqual(['row 1, column 3']);
	});

	test('an accepted build has no flagged section', () => {
		// HubWorkDialog's close button of test build sak8tw: every tier-1 check passed.
		const part = { x: 4, y: 4, width: 32, height: 32 };
		const look = sectionsMeasure(
			kept('accepted-button.design.png', part),
			kept('accepted-button.built.png', part),
			planSections(oneRow('×', { ...part, x: 1007, y: 139 }), part)
		);
		expect(look.flagged).toEqual([]);
	});

	test('a rejected build has its differing section flagged', () => {
		// HubWorkDialog's StatusFilterChip of build a4wjkh: a border the design does not draw.
		const part = { x: 4, y: 4, width: 91, height: 30 };
		const look = sectionsMeasure(
			kept('rejected-chip.design.png', part),
			kept('rejected-chip.built.png', part),
			planSections(oneRow('Show done', { ...part, x: 948, y: 192 }), part)
		);
		expect(look.flagged).toEqual(['Show done']);
		expect(look.scores[0].score).toBeGreaterThan(0.15);
	});
});
