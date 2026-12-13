import { createHash } from 'node:crypto';
import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	openSync,
	readSync,
	realpathSync
} from 'node:fs';
import { join } from 'node:path';

function invalid(): never {
	throw new Error('Invalid pinned visual fixture');
}

// JSON.parse keeps the last duplicate. Count source fields before trusting the decoded shape.
function fields(value: unknown, depth = 0): number {
	if (depth > 10) invalid();
	if (!value || typeof value !== 'object') return 0;
	let count = Array.isArray(value) ? 0 : Object.keys(value).length;
	for (const entry of Object.values(value)) count += fields(entry, depth + 1);
	return count;
}
function decode(bytes: Buffer): unknown {
	const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
	const result: unknown = JSON.parse(text);
	let keys = 0;
	for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?/g)) {
		if (token[0].endsWith(':')) keys++;
	}
	if (keys !== fields(result)) invalid();
	return result;
}

function location(root: string, item: string, planSha256: string) {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item) || !/^[a-f0-9]{64}$/.test(planSha256))
		invalid();
	let dir = realpathSync(root);
	for (const segment of ['output', 'build-approvals', item, planSha256]) {
		dir = join(dir, segment);
		if (!lstatSync(dir).isDirectory()) invalid();
	}
	return join(dir, 'visual-fixture.json');
}
function fileInfo(path: string) {
	const info = lstatSync(path);
	if (!info.isFile() || info.nlink !== 1 || !info.size || info.size > 65536) invalid();
	return info;
}
export function fixtureBytes(root: string, item: string, planSha256: string, pin: string) {
	const path = location(root, item, planSha256);
	const info = fileInfo(path);
	const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const actual = fstatSync(fd);
		if (
			!actual.isFile() ||
			actual.nlink !== 1 ||
			actual.dev !== info.dev ||
			actual.ino !== info.ino ||
			realpathSync(path) !== path
		)
			invalid();
		const bytes = Buffer.alloc(info.size);
		if (
			readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length ||
			fstatSync(fd).size !== bytes.length
		)
			invalid();
		if (createHash('sha256').update(bytes).digest('hex') !== pin) invalid();
		return decode(bytes);
	} finally {
		closeSync(fd);
	}
}
