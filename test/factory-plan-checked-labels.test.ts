import { PNG } from 'pngjs';
import { expect, test, vi } from 'vitest';
import { verifiedSheetRows } from '../src/commands/development-tooling/factory-command/factoryRunSheetRows';
import { loadRunStep } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import { printSheetLabel, visibleInk } from './support/factories/factorySheetLabels';

const parts = ['menu-title', 'item-cards', 'SharedTag'];
const labels = ['MENU-TITLE', 'ITEM-CARDS', 'SHAREDTAG'];
const dir = 'output/build-plans/Inbox/run-1';
const verdict = 'parts sheet review verdict';
const feedback = 'completeness and accuracy feedback';

function fixture(ids = parts, printed = labels, numbers = ['01', '02', '03']) {
	const board = new PNG({ width: 24, height: 24 });
	board.data.fill(255);
	const sheet = new PNG({ width: 408, height: 304, fill: true });
	const crops: Record<string, unknown> = {};
	for (const [i, id] of ids.entries()) {
		visibleInk(board, i * 8);
		printSheetLabel(sheet, 64 + i * 80, numbers[i], printed[i]);
		PNG.bitblt(board, sheet, 0, 8 * i, 20, 8, 24, 116 + i * 80);
		crops[id] = { x: 0, y: 8 * i, width: 20, height: 8, artboardId: 'wide' };
	}
	const plan = {
		dir,
		parts: ids,
		sections: ids
			.slice(0, 2)
			.map((id, i) => ({ id, title: 'Description ' + i, componentName: 'Widget' + i })),
		shared: [{ name: ids[2] }]
	};
	const checked = [...ids]
		.reverse()
		.map((id) => ({ id, artboardId: 'wide', status: 'pass', issues: [] }));
	const input = {
		'artboard captures': [{ id: 'wide', png: 'board' }],
		'vision-checked crops': checked,
		'union bounding box crops': crops
	};
	const read = () =>
		verifiedSheetRows(input, { dir, json: JSON.stringify(plan) }, sheet, () => board);
	return { input, read, sheet, checked };
}

test('reads actual numbered uppercase labels in saved order and preserves exact part IDs', () => {
	expect(fixture().read(), 'checked printed labels').toMatchObject(
		parts.map((partId, i) => ({
			row: '0' + (i + 1),
			partId,
			printedLabel: labels[i],
			labelVerified: true
		}))
	);
});

test.each(['MENU_TITLE', 'MENU TITLE', 'MENU.TITLE', 'MENU-__TITLE'])(
	'compares separator variant %s before judgment',
	(printed) => {
		const rows = fixture(parts, [printed, ...labels.slice(1)]).read();
		expect(rows[0]).toMatchObject({ partId: parts[0], printedLabel: printed, labelVerified: true });
	}
);
const faults: Array<[string, string[], string[]?]> = [
	['wrong label', ['OTHER', ...labels.slice(1)]],
	['swapped', [labels[1], labels[0], labels[2]]],
	['lost boundary', ['MENUTITLE', ...labels.slice(1)]],
	['suffix', ['MENU-TITLE-2', ...labels.slice(1)]],
	['blank shared', [labels[0], labels[1], '']],
	['component name', ['WIDGET0', ...labels.slice(1)]],
	['wrong number', labels, ['01', '03', '02']]
];
test.each(faults)('rejects %s even with every crop byte intact', (_, printed, numbers) => {
	expect(fixture(parts, printed, numbers).read).toThrowError(
		expect.objectContaining({ code: 'INVALID_INPUT' })
	);
});
test('refuses a partly erased glyph rather than guessing', () => {
	const { sheet, read } = fixture();
	sheet.data[(88 * sheet.width + 78) * 4] ^= 1;
	expect(read).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
});
test('rejects colliding normalized IDs across section and shared rows', () => {
	const ids = ['a-b', 'more', 'A_B'];
	expect(fixture(ids, ids).read).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
});
test('preserves exact keys in checked crops and geometry', () => {
	const { checked, read } = fixture();
	checked[2].id = 'MENU_TITLE';
	expect(read).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
});

test.each(['LABEL_MISMATCH', 'MISSING', 'WRONG_CROP', 'CLIPPED', 'ILLEGIBLE'])(
	'compiled review preserves %s even with verified identities',
	async (category) => {
		const { sheet, read, input } = fixture();
		const loaded = await loadRunStep('output/built-factories/UIPlanFactory/steps', {
			id: 'review-parts-sheet',
			kind: 'ai'
		});
		const rows = read();
		const issue = { category, partId: parts[1] };
		const model = vi.fn(
			async ({ prompt, facts }: { prompt: string; facts: Record<string, unknown> }) => {
				expect(facts['parts sheet rows']).toEqual(rows);
				expect(prompt).toContain('printedLabel');
				expect(prompt).toMatch(/case.insensitive/i);
				expect(prompt).toMatch(/separator/i);
				expect(prompt).toContain('pixels');
				expect(prompt).not.toContain('case-sensitive partId');
				return { [verdict]: 'FAIL', [feedback]: JSON.stringify([issue]) };
			}
		);
		await expect(
			loaded.fn(
				{
					...input,
					'parts sheet rows': rows,
					'plan.txt': 'Part list',
					'plan.md': 'Details',
					'generated parts sheet': { png: PNG.sync.write(sheet).toString('base64') },
					'routing decision: normal, mock, or shared-only': 'normal'
				},
				{ model }
			)
		).rejects.toMatchObject({
			code: 'AI_VALIDATION_FAILED',
			message: JSON.stringify({ reason: 'PARTS_SHEET_REJECTED', issues: [issue] })
		});
		expect(model).toHaveBeenCalledTimes(1);
	}
);
