// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactoryRunReceipt } from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunReceiptParts } from './factoryRunRunner.types';
import { tokenReport } from './factoryRunUsage';

export function writeRunReceipt(cfg: FactoryRunConfig, parts: FactoryRunReceiptParts) {
	mkdirSync(cfg.outDir, { recursive: true });
	const receiptPath = join(cfg.outDir, 'run-receipt.json');
	const failed = parts.stoppedAt ?? parts.receipts.find((r) => r.status === 'failed')?.stepId;
	const { name, flow, stoppedAt, receipts: steps, tally } = parts;
	const { costUsd, paidCalls, modelCalls, actions, tokenCalls, uiWiring, designMatch } = tally;
	const status: FactoryRunReceipt['status'] = failed ? 'failed' : 'passed';
	const mode: FactoryRunReceipt['mode'] = cfg.mock ? 'mock' : 'live';
	const tokenUsage = tokenReport(tokenCalls);
	const extra = {
		...(uiWiring ? { uiWiring } : {}),
		...(designMatch?.length ? { designMatch } : {})
	};
	const receipt: FactoryRunReceipt = {
		...{ name, flow, mode, status, stoppedAt, steps, costUsd, paidCalls, modelCalls },
		...{ tokenUsage, ...extra, actions, receiptPath }
	};
	writeFileSync(receiptPath, `${JSON.stringify(receipt, null, '\t')}\n`);
	return receipt;
}
