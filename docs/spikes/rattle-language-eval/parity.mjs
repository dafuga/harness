import assert from 'node:assert/strict';
import Packer from 'pngjs/lib/packer.js';
import { build, reference, selectFilter, supported } from './native.mjs';
import { render, sheets } from './sheets.mjs';

let seed = 0x75a3e1;
function random() {
	seed ^= seed << 13;
	seed ^= seed >>> 17;
	seed ^= seed << 5;
	return seed >>> 0;
}

function pixels(width, height, mode) {
	const size = width * height * 4;
	const buffer = Buffer.alloc(size + 1).subarray(1);
	for (let i = 0; i < size; i++) {
		if (mode === 0) buffer[i] = 0;
		else if (mode === 1) buffer[i] = 255;
		else if (mode === 2) buffer[i] = random() & 1 ? 255 : 0;
		else if (mode === 3) buffer[i] = (i % (4 * width)) + Math.floor(i / (4 * width));
		else if (mode === 4) buffer[i] = i < width * 4 ? random() : buffer[i - width * 4];
		else buffer[i] = random();
	}
	return buffer;
}

function properties(filters) {
	const packer = new Packer({});
	const seen = new Set();
	for (let i = 0; i < 10000; i++) {
		const width = i < 256 ? i + 1 : 1 + (random() % 129);
		const height = i % 31 === 0 ? 1 : 1 + (random() % 19);
		const input = pixels(width, height, i % 9);
		const copy = Buffer.from(input);
		const expected = reference.call(packer, input, width, height);
		for (let j = 0; j < expected.length; j += 4 * width + 1) seen.add(expected[j]);
		for (const filter of filters) {
			const got = filter.call(packer, input, width, height);
			assert(got.equals(expected), 'filtered bytes differ at case ' + i);
			assert(copy.equals(input), 'input changed at case ' + i);
		}
	}
	assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4]);
}

const names = ['c-scalar', 'c-intrinsics', 'c-asm', 'rust-scalar', 'rust-neon'];
const built = supported ? names.map((n) => build(n)) : [];
try {
	const filters = [selectFilter(null), ...built.map((b) => b.checked)];
	properties(filters);
	for (const sheet of Object.values(sheets)) {
		const original = render(sheet);
		for (const filter of filters) {
			assert(render(sheet, filter) === original, 'sheet PNG mismatch');
		}
	}
	console.log('PASS: 10000 property cases, all 5 filter IDs, and both sheets matched across', [
		'pngjs',
		...built.map((b) => b.variant)
	]);
} finally {
	for (const b of built) b.close();
}
