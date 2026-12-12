import type { PNG } from 'pngjs';

// Reverse the fixed 5x7 bitmap font in factoryPlanPartsSheet. Unrecognized ink,
// including the renderer's fallback glyph, must never be guessed from a plan ID.
const glyphs = new Map([
	['7e1111117e', 'A'],
	['7f49494936', 'B'],
	['3e41414122', 'C'],
	['7f4141221c', 'D'],
	['7f49494941', 'E'],
	['7f09090901', 'F'],
	['3e4149497a', 'G'],
	['7f0808087f', 'H'],
	['00417f4100', 'I'],
	['2040413f01', 'J'],
	['7f08142241', 'K'],
	['7f40404040', 'L'],
	['7f020c027f', 'M'],
	['7f0408107f', 'N'],
	['3e4141413e', 'O'],
	['7f09090906', 'P'],
	['3e4151215e', 'Q'],
	['7f09192946', 'R'],
	['2649494932', 'S'],
	['01017f0101', 'T'],
	['3f4040403f', 'U'],
	['1f2040201f', 'V'],
	['7f2018207f', 'W'],
	['6314081463', 'X'],
	['0304780403', 'Y'],
	['6151494543', 'Z'],
	['3e5149453e', '0'],
	['00427f4000', '1'],
	['4261514946', '2'],
	['2141454b31', '3'],
	['1814127f10', '4'],
	['2745454539', '5'],
	['3c4a494930', '6'],
	['0171090503', '7'],
	['3649494936', '8'],
	['064949291e', '9'],
	['0808080808', '-'],
	['4040404040', '_'],
	['0060600000', '.'],
	['0036360000', ':'],
	['2010080402', '/'],
	['0000000000', ' ']
]);
const background = 0xf0f4f8ff;
const numberInk = 0x00746fff;
const labelInk = 0x122437ff;

function invalid(): never {
	throw Error('Invalid printed parts sheet label.');
}

function bit(sheet: PNG, x: number, y: number, ink: number) {
	const i = 4 * (y * sheet.width + x);
	const next = i + 4 * sheet.width;
	const pixel = sheet.data.readUInt32BE(i);
	if (pixel !== ink && pixel !== background) invalid();
	if ([i + 4, next, next + 4].some((offset) => sheet.data.readUInt32BE(offset) !== pixel))
		invalid();
	return pixel === ink;
}

function glyph(sheet: PNG, x: number, y: number, ink: number) {
	const columns = Buffer.alloc(5);
	for (let column = 0; column < 6; column++) {
		for (let line = 0; line < 7; line++) {
			if (!bit(sheet, x + 2 * column, y + 2 * line, ink)) continue;
			if (column === 5) invalid();
			columns[column] |= 1 << line;
		}
	}
	return glyphs.get(columns.toString('hex')) ?? invalid();
}

function blank(sheet: PNG, left: number, right: number, y: number) {
	for (let line = y; line < y + 14; line++) {
		for (let x = left; x < right; x++) {
			if (sheet.data.readUInt32BE(4 * (line * sheet.width + x)) !== background) invalid();
		}
	}
}

// Only compare presentation. Preserve word boundaries, punctuation outside the
// supported separators, and exact saved IDs for every crop and diagnostic lookup.
export function labelKey(value: string) {
	if (!/^[a-zA-Z0-9 ._:/-]+$/.test(value) || !/[a-zA-Z0-9]/.test(value)) invalid();
	return value.toLowerCase().replace(/[ ._-]+/g, '-');
}

export function checkedSheetLabel(sheet: PNG, top: number, row: string, partId: string) {
	const y = top + 24;
	if (sheet.width < 90 || y + 14 > sheet.height) invalid();
	blank(sheet, 0, 24, y);
	for (let i = 0; i < row.length; i++) {
		if (glyph(sheet, 24 + i * 12, y, numberInk) !== row[i]) invalid();
	}
	blank(sheet, 24 + row.length * 12, 78, y);
	let text = '';
	let x = 78;
	for (; x + 12 <= sheet.width && text.length < 160; x += 12) text += glyph(sheet, x, y, labelInk);
	blank(sheet, x, sheet.width, y);
	const printedLabel = text.trimEnd();
	if (labelKey(printedLabel) !== labelKey(partId)) invalid();
	return { printedLabel, labelVerified: true as const };
}
