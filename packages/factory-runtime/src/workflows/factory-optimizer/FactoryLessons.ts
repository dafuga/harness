// @harness-uid u_4thk6umy22
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const HEADER =
	'# Factory optimizer lessons\n\nOne line per optimization attempt: what was tried, the result and why. Read before every pass.\n\n';

/** The shared `designs/factories/LESSONS.md` file of what worked and what did not. */
export class FactoryLessons {
	readonly path: string;

	constructor(root: string) {
		this.path = join(root, 'designs', 'factories', 'LESSONS.md');
	}

	/** The whole lessons file; empty before the first lesson. */
	async read(): Promise<string> {
		return readFile(this.path, 'utf8').catch((error: { code?: string }) => {
			if (error.code === 'ENOENT') return '';
			throw error;
		});
	}

	/** Add one lesson as a list item, creating the file with its header on first use. */
	async append(lesson: string): Promise<void> {
		const existing = await this.read();
		await mkdir(dirname(this.path), { recursive: true });
		const line = `- ${lesson.replace(/\s+/g, ' ').trim()}\n`;
		await appendFile(this.path, existing === '' ? HEADER + line : line, 'utf8');
	}
}
