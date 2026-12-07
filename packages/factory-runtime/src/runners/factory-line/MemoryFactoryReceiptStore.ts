import type { FactoryReceiptStore, FactoryRunStepReceipt } from './FactoryLineRunner.types';

export class MemoryFactoryReceiptStore implements FactoryReceiptStore {
	async read(runId: string): Promise<FactoryRunStepReceipt[]> {
		throw new Error(`not implemented: ${runId}`);
	}

	async write(receipt: FactoryRunStepReceipt): Promise<void> {
		throw new Error(`not implemented: ${receipt.key}`);
	}
}
