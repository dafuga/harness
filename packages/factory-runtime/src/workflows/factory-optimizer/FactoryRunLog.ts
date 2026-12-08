// @harness-uid u_i332jtxu7l
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { FactoryOptimizerError } from './FactoryOptimizerError';
import type { FactoryRunSummary } from './FactoryRunSummary.types';

const FACTORY_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** The append-only `designs/factories/<Name>/optimize/runs.jsonl` log of a factory's runs. */
export class FactoryRunLog {
	readonly path: string;

	constructor(root: string, factory: string) {
		if (!FACTORY_NAME.test(factory))
			throw new FactoryOptimizerError(`Invalid factory name: ${factory}`);
		this.path = join(root, 'designs', 'factories', factory, 'optimize', 'runs.jsonl');
	}

	/** Add one run as a new line; earlier lines are never rewritten. */
	async append(summary: FactoryRunSummary): Promise<void> {
		await mkdir(dirname(this.path), { recursive: true });
		await appendFile(this.path, `${JSON.stringify(summary)}\n`, 'utf8');
	}

	/** Every recorded run, oldest first; an absent log has no runs. */
	async read(): Promise<FactoryRunSummary[]> {
		const text = await readFile(this.path, 'utf8').catch((error: { code?: string }) => {
			if (error.code === 'ENOENT') return '';
			throw error;
		});
		return text
			.split('\n')
			.filter((line) => line.trim() !== '')
			.map((line) => JSON.parse(line) as FactoryRunSummary);
	}
}
