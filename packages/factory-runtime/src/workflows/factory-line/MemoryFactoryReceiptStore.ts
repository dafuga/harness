// @harness-uid u_3a3smxi4qd
import type { FactoryReceiptStore, FactoryRunStepReceipt } from './FactoryLineRunner.types';

/** Receipts kept in memory, in the order they were written; for tests and single-process runs. */
export class MemoryFactoryReceiptStore implements FactoryReceiptStore {
	private readonly runs = new Map<string, FactoryRunStepReceipt[]>();

	async read(runId: string): Promise<FactoryRunStepReceipt[]> {
		return (this.runs.get(runId) ?? []).map((receipt) => copyReceipt(receipt));
	}

	async write(receipt: FactoryRunStepReceipt): Promise<void> {
		const list = this.runs.get(receipt.runId) ?? [];
		list.push(copyReceipt(receipt));
		this.runs.set(receipt.runId, list);
	}
}

function copyReceipt(receipt: FactoryRunStepReceipt): FactoryRunStepReceipt {
	return JSON.parse(JSON.stringify(receipt)) as FactoryRunStepReceipt;
}
