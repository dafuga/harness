// bun compare.ts <beforeDir> <afterDir> [checkout]: lists missing pictures and pixel differences, writes diffs to <afterDir>/diff
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const [a, b, root = process.cwd()] = process.argv.slice(2) as [string, string, string?];
const { PNG } = createRequire(root + '/package.json')('pngjs');
mkdirSync(b + '/diff', { recursive: true });
let bad = 0, same = 0;
const names = new Set([...readdirSync(a), ...readdirSync(b)].filter((f) => f.endsWith('.png')));
for (const f of [...names].sort()) {
	if (!existsSync(a + '/' + f) || !existsSync(b + '/' + f)) { console.log('MISSING', f); bad++; continue; }
	const x = PNG.sync.read(readFileSync(a + '/' + f)), y = PNG.sync.read(readFileSync(b + '/' + f));
	if (x.width !== y.width || x.height !== y.height) { console.log('SIZE', f, `${x.width}x${x.height} -> ${y.width}x${y.height}`); bad++; continue; }
	let n = 0; const d = new PNG({ width: x.width, height: x.height });
	for (let i = 0; i < x.data.length; i += 4) {
		const off = Math.max(...[0, 1, 2].map((k) => Math.abs(x.data[i + k] - y.data[i + k]))) > 8;
		if (off) n++;
		for (const k of [0, 1, 2]) d.data[i + k] = off ? (k ? 0 : 255) : x.data[i + k] >> 2;
		d.data[i + 3] = 255;
	}
	if (n) { bad++; writeFileSync(b + '/diff/' + f, PNG.sync.write(d)); console.log('DIFF', f, n, 'pixels', ((400 * n) / x.data.length).toFixed(3) + '%'); } else same++;
}
console.log(same, 'identical,', bad, 'to review');
