import assert from 'node:assert/strict';
import Packer from 'pngjs/lib/packer.js';
import { build, reference, supported } from './native.mjs';
import { median, render, sheets } from './sheets.mjs';

function capture(sheet) {
	let frame;
	const png = render(sheet, function (data, width, height) {
		frame = { data, width, height };
		return reference.call(this, data, width, height);
	});
	return { ...frame, png };
}

function measure(variants, run, check) {
	const samples = variants.map(() => []);
	for (let round = 0; round < 36; round++) {
		for (let j = 0; j < variants.length; j++) {
			const index = (j + round) % variants.length;
			Bun.gc(true);
			const start = performance.now();
			const result = run(variants[index].fn);
			const elapsed = performance.now() - start;
			assert(check(result), `measured output differs for ${variants[index].name}`);
			if (round >= 3) samples[index].push(elapsed);
		}
	}
	return samples.map((times, i) => {
		const sorted = times.toSorted((a, b) => a - b);
		return {
			name: variants[i].name,
			ms: Number(median(times).toFixed(2)),
			p25: Number(sorted[8].toFixed(2)),
			p75: Number(sorted[24].toFixed(2)),
			p95: Number(sorted[31].toFixed(2))
		};
	});
}

function runAll(variants) {
	for (const [name, sheet] of Object.entries(sheets)) {
		const { data, width, height, png } = capture(sheet);
		const packer = new Packer({});
		const filter = (fn) => fn.call(packer, data, width, height);
		const expected = filter(reference);
		console.log(`\n=== ${name} (${width}x${height}) ===`);
		console.log(
			'filtered',
			measure(variants, filter, (r) => r.equals(expected))
		);
		console.log(
			'sheet',
			measure(
				variants,
				(fn) => render(sheet, fn),
				(r) => r === png
			)
		);
	}
}

assert(supported, 'Use an Apple Silicon Mac for native measurements');
const singleIdx = process.argv.indexOf('--single');
const singleName = singleIdx >= 0 ? process.argv[singleIdx + 1] : null;
const nativeNames = ['c-scalar', 'c-intrinsics', 'c-asm', 'rust-scalar', 'rust-neon'];
const selectedNative = singleName ? (singleName === 'pngjs' ? [] : [singleName]) : nativeNames;
const built = selectedNative.map((n) => build(n));
try {
	if (!singleName) {
		console.log(
			'build',
			built.map((b) => ({
				name: b.variant,
				buildMs: Number(b.buildMs.toFixed(1)),
				bytes: b.bytes,
				strippedBytes: b.strippedBytes
			}))
		);
	}
	const variants = [];
	if (!singleName || singleName === 'pngjs') variants.push({ name: 'pngjs', fn: reference });
	for (const b of built) variants.push({ name: b.variant, fn: b.checked });
	runAll(variants);
} finally {
	for (const b of built) b.close();
}
