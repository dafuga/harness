// @harness-uid u_r4kve6lmcl
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** An append-only JSON Lines file: each record is one line, and earlier lines are never rewritten. */
export class FactoryJsonLines<T> {
	constructor(readonly path: string) {}

	/** Add one record as a new line, creating the folder on first use. */
	async append(record: T): Promise<void> {
		await mkdir(dirname(this.path), { recursive: true });
		await appendFile(this.path, `${JSON.stringify(record)}\n`, 'utf8');
	}

	/** Every record, oldest first; an absent file has none. */
	async read(): Promise<T[]> {
		const text = await readFile(this.path, 'utf8').catch((error: { code?: string }) => {
			if (error.code === 'ENOENT') return '';
			throw error;
		});
		return text
			.split('\n')
			.filter((line) => line.trim() !== '')
			.map((line) => JSON.parse(line) as T);
	}
}
