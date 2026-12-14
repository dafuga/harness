import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { FactoryRunReceipt } from './factoryRun.types';

export const RECEIPT_CORRECTION_FILE = 'run-receipt.correction.json';

export interface ReceiptFieldCorrection {
	wrongValue?: unknown;
	correctedValue: unknown;
	reason: string;
}

export interface ReceiptCorrectionFile {
	version: 1;
	targetFile: 'run-receipt.json';
	targetSha256: string;
	recordedAt: string;
	wrongSince: string;
	fields: Record<string, ReceiptFieldCorrection>;
}

/**
 * Read a run-receipt.json and apply a sibling run-receipt.correction.json if its
 * targetSha256 matches the exact bytes of run-receipt.json. Never mutates files.
 */
export function readReceiptWithCorrection<T extends Partial<FactoryRunReceipt> = FactoryRunReceipt>(
	receiptPath: string
): T {
	const rawBytes = readFileSync(receiptPath);
	const receipt = JSON.parse(rawBytes.toString('utf8')) as Record<string, unknown>;
	const correctionPath = join(dirname(receiptPath), RECEIPT_CORRECTION_FILE);
	if (!existsSync(correctionPath)) return receipt as T;
	try {
		const correction = JSON.parse(readFileSync(correctionPath, 'utf8')) as Partial<ReceiptCorrectionFile>;
		if (correction.version !== 1 || correction.targetFile !== 'run-receipt.json' || !correction.fields) {
			return receipt as T;
		}
		const actualSha = createHash('sha256').update(rawBytes).digest('hex');
		if (correction.targetSha256 !== actualSha) return receipt as T;
		const patched: Record<string, unknown> = { ...receipt };
		for (const [field, entry] of Object.entries(correction.fields)) {
			if (!entry || typeof entry !== 'object') continue;
			if (entry.correctedValue === null || entry.correctedValue === undefined) {
				delete patched[field];
			} else {
				patched[field] = entry.correctedValue;
			}
		}
		return patched as T;
	} catch {
		return receipt as T;
	}
}
