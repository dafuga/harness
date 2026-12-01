// @harness-uid u_h2cj5iwl23
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { askStep } from './stepAsk';
import type { Work } from './stepImplement.types';
import { filePrompt } from './stepImplementPrompts';
import { importLines, unresolvedImports } from './stepImports';
import { templateFor, templates } from './stepTemplates';

const sourceReply = z.strictObject({ source: z.string().min(1).max(60_000) });

/** Write every file of the module once, each seeing the ones written before it. */
export async function author(work: Work, round: number, failures?: string): Promise<void> {
	const { files, ask, record } = work;
	const { cwd, task, signal } = work.options;
	for (const file of files) {
		const others = files
			.filter((name) => name !== file)
			.map((name) => ({ name, text: readFileSync(resolve(cwd, name), 'utf8') }))
			.filter(({ text }) => text);
		const prompt = filePrompt({
			file,
			imports: importLines(work.originals.get(file) ?? ''),
			others,
			current: readFileSync(resolve(cwd, file), 'utf8'),
			template: templates[templateFor(file, task.module.id)],
			failures
		});
		const step = 'implement-' + (files.indexOf(file) + 1);
		let reply = await askStep(ask, signal, { step, attempt: round, prompt }, sourceReply);
		for (let again = 0; again < 2 && 'data' in reply; again++) {
			const missing = unresolvedImports(cwd, file, reply.data.source);
			if (!missing.length) break;
			record({ event: 'implement-import', step, round, file, missing });
			const fix = `${prompt}\nYour last answer imported paths that do not exist: ${missing.join(', ')}. Use only the import lines listed above. Your last answer:\n${reply.data.source}`;
			reply = await askStep(ask, signal, { step, attempt: round, prompt: fix }, sourceReply);
		}
		record({ event: 'implement-result', step, round, file, ok: 'data' in reply });
		if ('data' in reply) work.write(file, reply.data.source);
	}
}
