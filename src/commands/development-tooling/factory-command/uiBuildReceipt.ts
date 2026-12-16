// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryRunReceipt } from './factoryRun.types';
import { assertOfflineEnvironment } from '../build-command/buildStages';

function store(item: string, mock: boolean) {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item))
		throw new ExpectedCliError('Invalid build item.');
	if (mock) assertOfflineEnvironment(process.env);
	return join('.cache', 'harness', 'factory-builds', mock ? 'mock' : 'live', item);
}

export function recordBuild(item: string, mock: boolean, receipt: FactoryRunReceipt) {
	const dir = store(item, mock);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'receipt.json'), JSON.stringify(receipt));
	return { ...receipt, item };
}

function readReceipt(file: string, mock: boolean) {
	const receipt = JSON.parse(readFileSync(file, 'utf8')) as FactoryRunReceipt | { status: 'smoke' };
	if (receipt.status === 'smoke')
		throw new ExpectedCliError('Smoke report is not a build receipt.');
	if (receipt.name !== 'UIBuildFactory' || receipt.mode !== (mock ? 'mock' : 'live'))
		throw new ExpectedCliError('Wrong factory build receipt.');
	return receipt;
}

export function readBuildAction(action: string, item: string, mock: boolean) {
	const dir = store(item, mock);
	const file = join(dir, 'receipt.json');
	if (!existsSync(file)) throw new ExpectedCliError('Unknown factory build item.');
	const receipt = readReceipt(file, mock);
	const cancel = join(dir, 'cancelled');
	if (action === 'cancel' && receipt.status === 'failed')
		writeFileSync(cancel, receipt.receiptPath);
	const status = cancelled(cancel, receipt.receiptPath) ? 'cancelled' : receipt.status;
	if (action === 'continue' && status === 'failed')
		throw new ExpectedCliError(
			'Factory stopped at ' + receipt.stoppedAt + '. Correct its inputs and rerun the build.'
		);
	return { ...receipt, item, status };
}

function cancelled(cancel: string, path: string) {
	return existsSync(cancel) && readFileSync(cancel, 'utf8') === path;
}
