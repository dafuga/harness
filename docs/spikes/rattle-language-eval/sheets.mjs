import { readFileSync } from 'node:fs';
import Packer from 'pngjs/lib/packer.js';
import { factoryPlanPartsSheet } from '../../../src/commands/development-tooling/factory-command/factoryPlanPartsSheet.ts';

function fixture(path, count) {
	const bytes = readFileSync(path);
	const width = bytes.readUInt32BE(16);
	const height = Math.floor(bytes.readUInt32BE(20) / count);
	const parts = Array.from({ length: count }, (_, i) => 'Part ' + (i + 1));
	const crops = Object.fromEntries(
		parts.map((part, i) => [part, { x: 0, y: i * height, width, height }])
	);
	return { parts, crops, captures: [{ id: 'board', png: bytes.toString('base64') }] };
}

export const sheets = {
	phone: fixture('designs/factories/UiDesign/sheet.png', 8),
	web: fixture('specification/features/planned/chat-choice-card/web-3-states-light.png', 3)
};

export function median(values) {
	return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
}

// Scoped to this synchronous standalone process. Never patch a shared app.
export function render(sheet, filter) {
	const original = Packer.prototype.filterData;
	try {
		if (filter) Packer.prototype.filterData = filter;
		return factoryPlanPartsSheet(sheet);
	} finally {
		Packer.prototype.filterData = original;
	}
}
