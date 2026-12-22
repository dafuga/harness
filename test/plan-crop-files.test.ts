import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	readCropData,
	writeCropData
} from '../src/commands/development-tooling/factory-command/UIPlanFactory/cropData';

const plan = 'output/build-plans/prototypes/harness-hub';
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'crop-files-'));
	mkdirSync(join(root, plan), { recursive: true });
	cpSync(join(plan, 'reference-crops.json'), join(root, plan, 'reference-crops.json'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const record = (id: string) => ({ crop: { id, sha256: 'a'.repeat(64) }, props: { title: 'Demo' } });
const known = 'component-ListRow-default-phone';

test('writes one file per approved crop beside the crops, and nothing else', () => {
	const before = readFileSync(join(root, plan, 'reference-crops.json'), 'utf8');
	const records = [record(known), record('component-ListRow-default-desktop')];
	expect(writeCropData(root, { target: 'ListRow', records })).toEqual({
		written: records.map(({ crop }) => crop.id)
	});
	expect(readdirSync(join(root, plan)).sort()).toEqual(['reference-crops.json', 'test-data']);
	expect(readdirSync(join(root, plan, 'test-data')).length).toBe(2);
	const saved = readFileSync(join(root, plan, 'test-data', `${known}.json`), 'utf8');
	expect(JSON.parse(saved)).toEqual(records[0]);
	expect(readFileSync(join(root, plan, 'reference-crops.json'), 'utf8')).toBe(before);
});

test.each(['component-Unknown-default-phone', '../escape', 'constructor', ''])(
	'refuses to write %o, and then writes none of the records',
	(id) => {
		const records = [record(known), record(id)];
		expect(() => writeCropData(root, { target: 'ListRow', records })).toThrow();
		expect(readdirSync(join(root, plan))).toEqual(['reference-crops.json']);
	}
);

test('reads no crop that is not approved', async () => {
	const crops = [{ id: 'component-Unknown-default-phone' }];
	await expect(readCropData(root, { target: 'ListRow', crops })).rejects.toThrow();
});

test('reads no crop whose picture is missing or changed', async () => {
	const crops = [{ id: known }];
	await expect(readCropData(root, { target: 'ListRow', crops })).rejects.toThrow(/reference crop/i);
});
