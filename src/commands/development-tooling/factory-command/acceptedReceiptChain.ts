import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export type ResolvedAcceptedCode =
	| {
			ok: true;
			entryReceiptPath: string;
			codeReceiptPath: string;
			codeSha256: string;
			partRaw: string;
			files: Array<{ path: string; content: string }>;
			receipt: Record<string, unknown>;
			chainWalked: string[];
	  }
	| {
			ok: false;
			code: 'SWEEP_NO_CODE' | 'SWEEP_HASH_MISMATCH' | 'SWEEP_SMOKE_NOT_PROOF';
			reason: string;
			entryReceiptPath: string;
			chainWalked: string[];
	  };

function sha256Hex(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}

function hashMatches(fullSha: string, expected: string): boolean {
	const a = fullSha.trim().toLowerCase();
	const b = expected.trim().toLowerCase();
	if (!a || !b) return false;
	return a.startsWith(b) || b.startsWith(a);
}

function readJsonSafe(filePath: string): Record<string, unknown> | null {
	if (!existsSync(filePath)) return null;
	try {
		return JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, unknown>;
	} catch {
		return null;
	}
}

function extractPartFromReceipt(receipt: Record<string, unknown>): {
	partRaw: string;
	codeSha256: string;
	files: Array<{ path: string; content: string }>;
} | null {
	const actions = Array.isArray(receipt.actions)
		? (receipt.actions as Array<{ stepId?: string; action?: string; request?: { part?: unknown } }>)
		: [];
	const modAct = [...actions]
		.reverse()
		.find(
			(a) =>
				(a.stepId === 'run-module-unit-tests' ||
					a.action === 'module-tests:invoke' ||
					a.action === 'part-tester:run') &&
				a.request?.part
		);
	if (!modAct?.request?.part) return null;
	const partRaw =
		typeof modAct.request.part === 'string'
			? modAct.request.part
			: JSON.stringify(modAct.request.part);
	const parsed = JSON.parse(partRaw) as { files?: Array<{ path: string; content: string }> };
	if (!Array.isArray(parsed.files) || parsed.files.length === 0) return null;
	return { partRaw, codeSha256: sha256Hex(partRaw), files: parsed.files };
}

function explicitParentReceipt(receipt: Record<string, unknown>): string | null {
	const resumed = receipt.resumed as Record<string, unknown> | undefined;
	if (!resumed || typeof resumed !== 'object') return null;
	const raw =
		typeof resumed.fromReceipt === 'string'
			? resumed.fromReceipt
			: typeof resumed.parentReceipt === 'string'
				? resumed.parentReceipt
				: typeof resumed.fromDir === 'string'
					? join(resumed.fromDir, 'run-receipt.json')
					: typeof resumed.sourceDir === 'string'
						? join(resumed.sourceDir, 'run-receipt.json')
						: null;
	return raw ? resolve(raw) : null;
}

function buildReceiptChain(pageDir: string): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	const pushIfExists = (receiptPath: string) => {
		const abs = resolve(receiptPath);
		if (!seen.has(abs) && existsSync(abs)) {
			seen.add(abs);
			out.push(abs);
		}
	};

	const entryReceipt = resolve(join(pageDir, 'run-receipt.json'));
	pushIfExists(entryReceipt);

	// Follow explicit resumed-from pointers if present
	let cursor: string | null = entryReceipt;
	for (let hops = 0; hops < 8 && cursor; hops += 1) {
		const rec = readJsonSafe(cursor);
		const parent = rec ? explicitParentReceipt(rec) : null;
		if (!parent || seen.has(parent)) break;
		pushIfExists(parent);
		cursor = parent;
	}

	// Walk up resume-* directories, checking earlier sibling resume-* folders (newest first) and parent
	let curDir = resolve(pageDir);
	while (true) {
		pushIfExists(join(curDir, 'run-receipt.json'));
		if (!basename(curDir).startsWith('resume-')) break;
		const parentDir = dirname(curDir);
		if (parentDir === curDir) break;
		const curName = basename(curDir);
		try {
			const siblings = readdirSync(parentDir, { withFileTypes: true })
				.filter((e) => e.isDirectory() && e.name.startsWith('resume-') && e.name < curName)
				.map((e) => e.name)
				.sort()
				.reverse();
			for (const sib of siblings) {
				pushIfExists(join(parentDir, sib, 'run-receipt.json'));
			}
		} catch {
			/* ignore unreadable parent */
		}
		curDir = parentDir;
	}
	return out;
}

/**
 * Resolve the tested ui-part-code for an accepted build by following its receipt resume chain.
 * Verifies the code hash against expectedHash (and entry receipt verifiedHashes.codeSha256).
 * Fails closed with SWEEP_NO_CODE or SWEEP_HASH_MISMATCH when missing or mismatched.
 */
export function resolveAcceptedReceiptCode(pageDir: string, expectedHash?: string): ResolvedAcceptedCode {
	const entryReceiptPath = resolve(join(pageDir, 'run-receipt.json'));
	const entryReceipt = readJsonSafe(entryReceiptPath);
	const chain = buildReceiptChain(pageDir);
	if (!entryReceipt) {
		if (existsSync(resolve(join(pageDir, 'smoke-report.json')))) {
			return {
				ok: false,
				code: 'SWEEP_SMOKE_NOT_PROOF',
				reason: `Refused smoke-report.json at ${pageDir}: smoke runs are not accepted build proof`,
				entryReceiptPath,
				chainWalked: chain
			};
		}
		return {
			ok: false,
			code: 'SWEEP_NO_CODE',
			reason: `Missing entry run-receipt.json at ${entryReceiptPath}`,
			entryReceiptPath,
			chainWalked: chain
		};
	}
	if (entryReceipt.status === 'smoke') {
		return {
			ok: false,
			code: 'SWEEP_SMOKE_NOT_PROOF',
			reason: `Refused smoke receipt (status="smoke") at ${entryReceiptPath}: smoke runs are not accepted build proof`,
			entryReceiptPath,
			chainWalked: chain
		};
	}

	const resumed = entryReceipt.resumed as { verifiedHashes?: { codeSha256?: string } } | undefined;
	const verifiedCodeSha =
		typeof resumed?.verifiedHashes?.codeSha256 === 'string'
			? resumed.verifiedHashes.codeSha256.trim()
			: undefined;

	if (expectedHash && verifiedCodeSha && !hashMatches(verifiedCodeSha, expectedHash)) {
		return {
			ok: false,
			code: 'SWEEP_HASH_MISMATCH',
			reason: `Entry receipt verifiedHashes.codeSha256 (${verifiedCodeSha.slice(0, 12)}) differs from expected accepted hash (${expectedHash})`,
			entryReceiptPath,
			chainWalked: chain
		};
	}

	const requiredHash = (expectedHash?.trim() || verifiedCodeSha || '').toLowerCase();
	const mismatched: string[] = [];

	for (const receiptPath of chain) {
		const rec = receiptPath === entryReceiptPath ? entryReceipt : readJsonSafe(receiptPath);
		if (!rec) continue;
		if (rec.status === 'smoke') {
			return {
				ok: false,
				code: 'SWEEP_SMOKE_NOT_PROOF',
				reason: `Refused smoke receipt (status="smoke") in chain at ${receiptPath}: smoke runs are not accepted build proof`,
				entryReceiptPath,
				chainWalked: chain
			};
		}
		const extracted = extractPartFromReceipt(rec);
		if (!extracted) continue;
		if (!requiredHash || hashMatches(extracted.codeSha256, requiredHash)) {
			return {
				ok: true,
				entryReceiptPath,
				codeReceiptPath: receiptPath,
				codeSha256: extracted.codeSha256,
				partRaw: extracted.partRaw,
				files: extracted.files,
				receipt: rec,
				chainWalked: chain
			};
		}
		mismatched.push(`${extracted.codeSha256.slice(0, 12)} (${receiptPath})`);
	}

	if (mismatched.length > 0) {
		return {
			ok: false,
			code: 'SWEEP_HASH_MISMATCH',
			reason: `No receipt in resume chain matched expected hash ${requiredHash.slice(0, 12)} (found: ${mismatched.join(', ')})`,
			entryReceiptPath,
			chainWalked: chain
		};
	}
	return {
		ok: false,
		code: 'SWEEP_NO_CODE',
		reason: `No ui-part-code found in receipt chain starting at ${entryReceiptPath} (walked ${chain.length} receipt(s))`,
		entryReceiptPath,
		chainWalked: chain
	};
}
