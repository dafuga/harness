// @harness-uid u_bhi4f7szbs
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	CosExitReceipt,
	CosIntentionalStopMarker,
	CosReceiptTrackerState
} from '../CosExitReceiptService.types';

const receiptFilePattern = /^[a-zA-Z0-9._-]{1,120}\.json$/;

export class CosExitReceiptStore {
	private readonly receiptsDirectory: string;
	private readonly statePath: string;
	private readonly stopMarkerPath: string;

	constructor(private readonly root: string) {
		this.receiptsDirectory = join(root, 'receipts');
		this.statePath = join(root, 'state.json');
		this.stopMarkerPath = join(root, 'intentional-stop.json');
	}

	readState(sessionName: string): CosReceiptTrackerState {
		const parsed = readJsonFile<CosReceiptTrackerState>(this.statePath);
		if (parsed?.version === 1 && parsed.sessionName === sessionName) return parsed;
		return { version: 1, sessionName, live: null, pendingRestartReceiptId: null };
	}

	writeState(state: CosReceiptTrackerState): void {
		this.ensureDirectories();
		writeJsonAtomic(this.statePath, state);
	}

	readIntentionalStop(): CosIntentionalStopMarker | null {
		const parsed = readJsonFile<CosIntentionalStopMarker>(this.stopMarkerPath);
		return parsed?.version === 1 ? parsed : null;
	}

	writeIntentionalStop(marker: CosIntentionalStopMarker): void {
		this.ensureDirectories();
		writeJsonAtomic(this.stopMarkerPath, marker);
	}

	clearIntentionalStop(): void {
		rmSync(this.stopMarkerPath, { force: true });
	}

	saveReceipt(receipt: CosExitReceipt): void {
		this.ensureDirectories();
		writeJsonAtomic(join(this.receiptsDirectory, `${receipt.id}.json`), receipt);
	}

	readReceipt(id: string): CosExitReceipt | null {
		if (!/^[a-zA-Z0-9._-]{1,120}$/.test(id)) return null;
		const parsed = readJsonFile<CosExitReceipt>(join(this.receiptsDirectory, `${id}.json`));
		return parsed?.version === 1 ? parsed : null;
	}

	listReceipts(): CosExitReceipt[] {
		try {
			const files = readdirSync(this.receiptsDirectory)
				.filter((name) => receiptFilePattern.test(name))
				.sort();
			const receipts: CosExitReceipt[] = [];
			for (const file of files) {
				const parsed = readJsonFile<CosExitReceipt>(join(this.receiptsDirectory, file));
				if (parsed?.version === 1) receipts.push(parsed);
			}
			return receipts.sort((a, b) => a.firstMissingAt - b.firstMissingAt);
		} catch (error) {
			if (isNotFound(error)) return [];
			throw error;
		}
	}

	private ensureDirectories(): void {
		mkdirSync(this.root, { recursive: true, mode: 0o700 });
		mkdirSync(this.receiptsDirectory, { recursive: true, mode: 0o700 });
	}
}

function readJsonFile<T>(path: string): T | null {
	try {
		return JSON.parse(readFileSync(path, 'utf8')) as T;
	} catch (error) {
		if (isNotFound(error)) return null;
		return null;
	}
}

function writeJsonAtomic(path: string, value: unknown): void {
	const tmp = `${path}.tmp.${process.pid}.${Date.now()}`;
	writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
	renameSync(tmp, path);
}

function isNotFound(error: unknown): boolean {
	return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
}
