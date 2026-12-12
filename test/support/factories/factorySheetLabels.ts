import type { PNG } from 'pngjs';

// Fixed row-major test sprites for the native sheet font. These exercise the reader
// without asking it for expected pixels or requiring the renderer on older stacks.
const sprites: Record<string, string> = {
	A: '0e1111111f1111',
	B: '0f11110f11110f',
	C: '0e11010101110e',
	D: '07091111110907',
	E: '1f01010f01011f',
	F: '1f01010f010101',
	G: '0e11011d11111e',
	H: '1111111f111111',
	I: '0e04040404040e',
	J: '1c080808080906',
	K: '11090503050911',
	L: '0101010101011f',
	M: '111b1515111111',
	N: '11111315191111',
	O: '0e11111111110e',
	P: '0f11110f010101',
	Q: '0e111111150916',
	R: '0f11110f050911',
	S: '0e11010e10110e',
	T: '1f040404040404',
	U: '1111111111110e',
	V: '11111111110a04',
	W: '11111115151b11',
	X: '11110a040a1111',
	Y: '11110a04040404',
	Z: '1f10080402011f',
	'0': '0e11191513110e',
	'1': '0406040404040e',
	'2': '0e11100804021f',
	'3': '1f08040810110e',
	'4': '080c0a091f0808',
	'5': '1f010f1010110e',
	'6': '0c02010f11110e',
	'7': '1f100804020202',
	'8': '0e11110e11110e',
	'9': '0e11111e100806',
	'-': '0000001f000000',
	_: '0000000000001f',
	'.': '00000000000606',
	':': '00060600060600',
	'/': '00100804020100',
	' ': '00000000000000'
};

function ink(sheet: PNG, x: number, y: number, color: number) {
	const offset = (y * sheet.width + x) * 4;
	for (const i of [offset, offset + sheet.width * 4]) {
		sheet.data.writeUInt32BE(color, i);
		sheet.data.writeUInt32BE(color, i + 4);
	}
}

function print(sheet: PNG, [x, y]: [number, number], letters: string, color: number) {
	for (const letter of letters.toUpperCase()) {
		const bits = Buffer.from(sprites[letter], 'hex');
		for (let line = 0; line < 7; line++) {
			for (let col = 0; col < 5; col++) {
				if (bits[line] & (1 << col)) ink(sheet, x + 2 * col, y + 2 * line, color);
			}
		}
		x += 12;
	}
}

export function printSheetLabel(sheet: PNG, top: number, row: string, text: string) {
	const start = (top + 24) * sheet.width * 4;
	sheet.data.fill(Buffer.from('f0f4f8ff', 'hex'), start, start + sheet.width * 14 * 4);
	print(sheet, [24, top + 24], row, 0x00746fff);
	print(sheet, [78, top + 24], text, 0x122437ff);
}

export function visibleInk(board: PNG, top: number) {
	const start = top * board.width * 4;
	board.data.writeUInt32BE(0x123456ff, start);
	board.data.writeUInt32BE(0xffeeddff, start + 4);
}
