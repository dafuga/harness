// @harness-uid u_kw7hf3onif
import {
	existsSync,
	linkSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { MockReceipt } from './buildStages.types';

function directory(item: string) {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item))
		throw new ExpectedCliError('Invalid build item.');
	return join('.cache', 'harness', 'mock-builds', item);
}

/** Link a complete snapshot into the next position. Concurrent writers cannot replace a decision. */
export function saveReceipt(receipt: MockReceipt, version: number) {
	const dir = directory(receipt.item);
	mkdirSync(dir, { recursive: true });
	const pending = join(dir, randomUUID() + '.tmp');
	writeFileSync(pending, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
	try {
		linkSync(pending, join(dir, version + '.json'));
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'EEXIST')
			throw new ExpectedCliError('Build already exists or changed concurrently. Read its status.');
		throw error;
	} finally {
		unlinkSync(pending);
	}
}

export function currentReceipt(item: string) {
	const dir = directory(item);
	const versions = existsSync(dir)
		? readdirSync(dir).filter((name) => /^\d+\.json$/.test(name))
		: [];
	if (!versions.length) throw new ExpectedCliError('Unknown mock build.');
	const version = Math.max(...versions.map((file) => Number.parseInt(file, 10)));
	const receipt: MockReceipt = JSON.parse(readFileSync(join(dir, version + '.json'), 'utf8'));
	if (receipt.item !== item || receipt.mode !== 'MOCK')
		throw new ExpectedCliError('Invalid mock receipt.');
	return { receipt, version };
}
