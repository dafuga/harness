import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { ReferenceCropEntry } from './prototypeReferenceCrops.types';

export function sha256Hex(data: Buffer | string): string {
	return createHash('sha256').update(data).digest('hex');
}

export function pngHeaderDimensions(bytes: Buffer): { width: number; height: number } {
	const magic = '89504e470d0a1a0a0000000d49484452';
	if (bytes.length < 24 || bytes.subarray(0, 16).toString('hex') !== magic) {
		throw new ExpectedCliError('Invalid PNG header for reference crop.');
	}
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

export function readRegularFile(filePath: string): Buffer {
	const stats = lstatSync(filePath, { throwIfNoEntry: false });
	if (!stats?.isFile()) {
		throw new ExpectedCliError('Missing or non-regular reference crop file: ' + filePath);
	}
	return readFileSync(filePath);
}

export function verifyCropFile(planDir: string, entry: ReferenceCropEntry): Buffer {
	const filePath = resolve(planDir, entry.file);
	const bytes = readRegularFile(filePath);
	if (bytes.length !== entry.bytes || sha256Hex(bytes) !== entry.sha256) {
		throw new ExpectedCliError('Reference crop SHA256 mismatch for ' + entry.id);
	}
	const dims = pngHeaderDimensions(bytes);
	if (dims.width !== entry.width || dims.height !== entry.height) {
		throw new ExpectedCliError('Reference crop dimensions mismatch for ' + entry.id);
	}
	return bytes;
}
