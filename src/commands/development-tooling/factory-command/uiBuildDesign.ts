// @harness-uid u_kw7hf3onif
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
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const identity = z.object({
	item: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/),
	name: z.string().min(1),
	planCommit: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
	planSha256: digest
});
const bundle = z.strictObject({
	...identity.shape,
	sheetSha256: digest,
	responsiveSheetSha256: digest,
	instructions: z.array(z.string().max(2048).regex(/\S/)).min(1).max(32)
});

function invalid(): never {
	throw new ExpectedCliError('Invalid UI build design binding, sheet or digest.');
}

function hash(bytes: Buffer) {
	return createHash('sha256').update(bytes).digest('hex');
}

function image(bytes: Buffer) {
	const facts = mediaFacts(bytes, 'image/png');
	if (!('width' in facts) || facts.width < 2 || facts.height < 2) invalid();
	return bytes.toString('base64');
}

function fileInfo(path: string, limit: number) {
	const info = lstatSync(path);
	if (!info.isFile() || info.nlink !== 1 || !info.size || info.size > limit) invalid();
	return info;
}

// Only fixed siblings in the item and plan-specific directory. Never follow a link or open a FIFO.
export function pinnedFile(dir: string, file: string, limit: number, expected: string) {
	const path = join(dir, file);
	const info = fileInfo(path, limit);
	const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const actual = fstatSync(fd);
		if (
			!actual.isFile() ||
			actual.dev !== info.dev ||
			actual.ino !== info.ino ||
			realpathSync(path) !== path
		)
			invalid();
		const bytes = Buffer.alloc(info.size);
		if (
			readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length ||
			fstatSync(fd).size !== bytes.length ||
			hash(bytes) !== expected
		)
			invalid();
		return bytes;
	} finally {
		closeSync(fd);
	}
}

function directory(root: string, info: z.infer<typeof identity>) {
	let dir = realpathSync(root);
	for (const segment of ['output', 'build-approvals', info.item, info.planSha256]) {
		dir = join(dir, segment);
		if (!lstatSync(dir).isDirectory()) invalid();
	}
	return dir;
}

/** The external release pins the exact optional bundle. Neither it nor a plan grants approval. */
export function buildDesign(root: string, input: unknown, parts: Buffer, pin: unknown) {
	try {
		const info = identity.parse(input);
		const sheetSha256 = hash(parts);
		const reference = { ...info, sheetSha256, png: image(parts) };
		if (pin === undefined) return { ...reference, instructions: [] };
		const expected = digest.parse(pin);
		const dir = directory(root, info);
		const json = pinnedFile(dir, 'design.json', 65536, expected);
		const scope = bundle.parse(JSON.parse(json.toString('utf8')));
		if (
			scope.item !== info.item ||
			scope.name !== info.name ||
			scope.planCommit !== info.planCommit ||
			scope.planSha256 !== info.planSha256 ||
			scope.sheetSha256 !== sheetSha256
		)
			invalid();
		const { responsiveSheetSha256, instructions } = scope;
		const full = pinnedFile(dir, 'responsive-sheet.png', 8 * 1024 * 1024, responsiveSheetSha256);
		return { ...reference, responsiveSheetSha256, responsivePng: image(full), instructions };
	} catch {
		return invalid();
	}
}
