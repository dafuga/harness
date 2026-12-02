import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Groups rendered PNGs under `output/designs/<canvas>/` into 2-3 HTML contact-sheet montages
 * so an agent can inspect all artboards with minimal screenshot reads.
 *
 * Usage: bun designs/_kit/montage.ts <canvas> [--per-sheet 8]
 */
const args = process.argv.slice(2);
const canvas = args.find((arg) => !arg.startsWith('--'));
const perSheetIndex = args.indexOf('--per-sheet');
const perSheet = perSheetIndex >= 0 ? Math.max(1, Number(args[perSheetIndex + 1]) || 8) : 8;

if (!canvas) {
	console.error('Usage: bun designs/_kit/montage.ts <canvas> [--per-sheet 8]');
	process.exit(1);
}

const dir = resolve('output/designs', canvas);
if (!existsSync(dir)) {
	console.error(`No renders found at ${dir}. Run \`harness design render ${canvas}\` first.`);
	process.exit(1);
}

const images = readdirSync(dir)
	.filter((file) => file.endsWith('.png') && !file.startsWith('montage-'))
	.sort();

if (!images.length) {
	console.error(`No PNG files found in ${dir}.`);
	process.exit(1);
}

const written: string[] = [];
for (let offset = 0; offset < images.length; offset += perSheet) {
	const batch = images.slice(offset, offset + perSheet);
	const index = Math.floor(offset / perSheet) + 1;
	const outPath = join(dir, `montage-${index}.html`);
	const tiles = batch
		.map(
			(file) =>
				`<figure><img src="${file}" alt="${file}" /><figcaption>${file}</figcaption></figure>`
		)
		.join('\n');
	const html = `<!doctype html><html><head><meta charset="utf-8" /><title>${canvas} montage ${index}</title>
<style>body{margin:16px;background:#111;color:#eee;font-family:system-ui,sans-serif}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}figure{margin:0;background:#1d1d1d;padding:8px;border-radius:8px}img{width:100%;height:auto;display:block;border-radius:4px}figcaption{margin-top:6px;font-size:12px;color:#bbb}</style>
</head><body><div class="grid">${tiles}</div></body></html>`;
	writeFileSync(outPath, html, 'utf8');
	written.push(outPath);
}

console.log(written.join('\n'));
