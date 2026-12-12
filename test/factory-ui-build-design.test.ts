import { createHash } from 'node:crypto';
import {
	linkSync,
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, expect, test } from 'vitest';
import { buildDesign } from '../src/commands/development-tooling/factory-command/uiBuildDesign';

const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const plan = {
	item: 'plan-1',
	name: 'Checkout',
	planCommit: 'c'.repeat(40),
	planSha256: hash('plan')
};
const png = (width: number) => PNG.sync.write(new PNG({ width, height: 90, fill: true }));
const parts = png(120);
const sheet = png(240);
const design = {
	...plan,
	sheetSha256: hash(parts),
	responsiveSheetSha256: hash(sheet),
	instructions: ['Use the existing phone tabs.']
};
const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function staged(changes: Record<string, unknown> = {}) {
	const root = mkdtempSync(join(tmpdir(), 'synthetic-design-'));
	roots.push(root);
	const dir = join(root, 'output', 'build-approvals', plan.item, plan.planSha256);
	mkdirSync(dir, { recursive: true });
	const bytes = JSON.stringify({ ...design, ...changes });
	const pin = hash(bytes);
	const json = join(dir, 'design.json');
	const image = join(dir, 'responsive-sheet.png');
	writeFileSync(json, bytes);
	writeFileSync(image, sheet);
	return { root, dir, json, image, pin, read: () => buildDesign(root, plan, parts, pin) };
}

test('binds exact bytes, identity and scope only with an external digest', () => {
	const { read, root } = staged();
	expect(read()).toEqual({
		...design,
		png: parts.toString('base64'),
		responsivePng: sheet.toString('base64')
	});
	expect(buildDesign(root, plan, parts, undefined)).toEqual({
		...plan,
		sheetSha256: hash(parts),
		png: parts.toString('base64'),
		instructions: []
	});
	for (const bad of [null, false, '../design.json', '0'.repeat(64), { path: 'ignored' }])
		expect(() => buildDesign(root, plan, parts, bad)).toThrow(/design binding/);
});

test.each([
	{ item: 'other' },
	{ name: 'other' },
	{ planCommit: 'a'.repeat(40) },
	{ planSha256: hash('other') },
	{ sheetSha256: hash(sheet) },
	{ responsiveSheetSha256: hash(parts) },
	{ instructions: [] },
	{ instructions: [' '] },
	{ instructions: ['a'.repeat(2049)] },
	{ path: '../../other.png' },
	{ approved: true }
])('rejects a differently scoped or ambiguous bundle %o', (change) => {
	expect(staged(change).read).toThrow(/design binding/);
});

test('rejects substitutions after pinning and invalid or placeholder media', () => {
	const { root, pin, read, json, image } = staged();
	writeFileSync(image, parts);
	expect(read).toThrow(/design binding/);
	writeFileSync(image, sheet);
	writeFileSync(json, JSON.stringify(design) + ' ');
	expect(read).toThrow(/design binding/);
	for (const invalid of [Buffer.from('not PNG'), png(1), parts.subarray(0, 40)])
		expect(() => buildDesign(root, plan, invalid, undefined)).toThrow(/design binding/);
	expect(() => buildDesign(root, { ...plan, item: '../other' }, parts, pin)).toThrow(
		/design binding/
	);
	const fake = staged({ responsiveSheetSha256: hash('not PNG') });
	writeFileSync(fake.image, 'not PNG');
	expect(fake.read).toThrow(/design binding/);
});

test.each(['json', 'image', 'dir'] as const)(
	'rejects a symlink at %s even with matching bytes',
	(key) => {
		const fixture = staged();
		const path = fixture[key];
		const other = join(fixture.root, 'sibling');
		renameSync(path, other);
		symlinkSync(other, path);
		expect(fixture.read).toThrow(/design binding/);
	}
);

test('refuses unbounded files and hard links', () => {
	const { json, read, root } = staged();
	linkSync(json, join(root, 'second'));
	expect(read).toThrow(/design binding/);
	const huge = staged();
	writeFileSync(huge.json, 'x'.repeat(65537));
	expect(huge.read).toThrow(/design binding/);
});
