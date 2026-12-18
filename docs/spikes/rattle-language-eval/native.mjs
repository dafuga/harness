import { dlopen } from 'bun:ffi';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Packer from 'pngjs/lib/packer.js';

export const reference = Packer.prototype.filterData;
export const supported = process.platform === 'darwin' && process.arch === 'arm64';

function eligible(options, data, width, height) {
	return (
		options.colorType === 6 &&
		options.inputColorType === 6 &&
		options.bitDepth === 8 &&
		(!('filterType' in options) || options.filterType === -1) &&
		Number.isSafeInteger(width) &&
		width > 0 &&
		Number.isSafeInteger(height) &&
		height > 0 &&
		width * height <= 32_000_000 &&
		Buffer.isBuffer(data) &&
		data.length === width * height * 4
	);
}

export function selectFilter(kernel, fallback = reference) {
	if (!kernel) return reference;
	return function (data, width, height) {
		if (eligible(this._options, data, width, height)) {
			const out = Buffer.alloc(data.length + height);
			const shape = new Uint32Array([width, height, data.length, out.length]);
			if (kernel(data, out, shape, shape.length) === 1) return out;
		}
		return fallback.call(this, data, width, height);
	};
}

function compileCommand(variant, library) {
	const dir = import.meta.dir;
	if (variant === 'rust-scalar' || variant === 'rust-neon') {
		const extra = variant === 'rust-neon' ? ['--cfg', 'neon'] : [];
		return [
			'rustc',
			[
				'--edition=2021',
				'--crate-type=cdylib',
				'-C',
				'opt-level=3',
				'-C',
				'lto=fat',
				...extra,
				join(dir, 'filter.rs'),
				'-o',
				library
			]
		];
	}
	const flags =
		variant === 'c-scalar'
			? ['-DSCALAR', '-fno-vectorize', '-fno-slp-vectorize']
			: variant === 'c-intrinsics'
				? ['-DINTRINSICS']
				: [];
	return [
		'clang',
		[
			'-std=c11',
			'-Wall',
			'-Wextra',
			'-Werror',
			'-O3',
			'-dynamiclib',
			...flags,
			join(dir, 'filter.c'),
			'-o',
			library
		]
	];
}

export function build(variant) {
	if (!supported) return { filter: reference, close() {} };
	const dir = mkdtempSync(join(tmpdir(), `rattle-eval-${variant}-`));
	try {
		const library = join(dir, 'filter.dylib');
		const [cmd, args] = compileCommand(variant, library);
		const start = performance.now();
		execFileSync(cmd, args);
		const buildMs = performance.now() - start;
		const bytes = statSync(library).size;
		const stripped = join(dir, 'filter.stripped.dylib');
		copyFileSync(library, stripped);
		execFileSync('strip', ['-x', stripped]);
		const strippedBytes = statSync(stripped).size;
		const handle = dlopen(library, {
			filter_rgba: { args: ['ptr', 'ptr', 'ptr', 'u32'], returns: 'i32' }
		});
		return {
			variant,
			filter: selectFilter(handle.symbols.filter_rgba),
			checked: selectFilter(handle.symbols.filter_rgba, () => {
				throw Error(`unexpected fallback during ${variant} trial`);
			}),
			buildMs,
			bytes,
			strippedBytes,
			close: () => handle.close()
		};
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
