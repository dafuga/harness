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

/** A smoke report can never be used as accepted build proof; a buildHost receipt requires matching ranOn. */
export function assertReceiptHostIdentity(receipt: Partial<FactoryRunReceipt>): void {
	if (receipt.status === 'smoke') {
		throw Object.assign(
			new Error('E_SMOKE_NOT_PROOF: smoke report (status="smoke") cannot be used as build proof'),
			{ code: 'E_SMOKE_NOT_PROOF' }
		);
	}
	if (receipt.buildHost && receipt.ranOn !== receipt.buildHost) {
		throw Object.assign(
			new Error(
				`E_INVALID_RECEIPT_HOST: receipt declares buildHost="${receipt.buildHost}" without matching ranOn="${receipt.ranOn ?? ''}"`
			),
			{ code: 'E_INVALID_RECEIPT_HOST' }
		);
	}
}

/**
 * Read a run-receipt.json and apply a sibling run-receipt.correction.json if its
 * targetSha256 matches the exact bytes of run-receipt.json. Never mutates files.
 * Rejects any receipt that declares buildHost without a matching ranOn.
 */
export function readReceiptWithCorrection<T extends Partial<FactoryRunReceipt> = FactoryRunReceipt>(
	receiptPath: string
): T {
	const rawBytes = readFileSync(receiptPath);
	const receipt = JSON.parse(rawBytes.toString('utf8')) as Record<string, unknown>;
	const correctionPath = join(dirname(receiptPath), RECEIPT_CORRECTION_FILE);
	let result: Record<string, unknown> = receipt;
	if (existsSync(correctionPath)) {
		try {
			const correction = JSON.parse(readFileSync(correctionPath, 'utf8')) as Partial<ReceiptCorrectionFile>;
			if (correction.version === 1 && correction.targetFile === 'run-receipt.json' && correction.fields) {
				const actualSha = createHash('sha256').update(rawBytes).digest('hex');
				if (correction.targetSha256 === actualSha) {
					const patched: Record<string, unknown> = { ...receipt };
					for (const [field, entry] of Object.entries(correction.fields)) {
						if (!entry || typeof entry !== 'object') continue;
						if (entry.correctedValue === null || entry.correctedValue === undefined) {
							delete patched[field];
						} else {
							patched[field] = entry.correctedValue;
						}
					}
					result = patched;
				}
			}
		} catch {
			/* ignore malformed correction file */
		}
	}
	assertReceiptHostIdentity(result as Partial<FactoryRunReceipt>);
	return result as T;
}
