import { z } from 'zod';

const waveSchema = z.strictObject({
	name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/),
	page: z.string().regex(/^[A-Za-z0-9]+$/),
	target: z.string().min(1),
	parts: z.array(z.string().min(1)).min(1),
	budgetUsd: z.number().positive(),
	concurrency: z.int().min(1).max(3),
	goal: z.string().min(1),
	owner: z.string().min(1)
});

export type Wave = z.infer<typeof waveSchema>;

export function parseWave(text: string): Wave {
	return waveSchema.parse(JSON.parse(text));
}

export function buildArguments(wave: Wave): string[] {
	return [
		'src/cli/index.ts',
		'build',
		'page',
		wave.page,
		'--target',
		wave.target,
		'--parts',
		wave.parts.join(','),
		'--model',
		'claude-haiku-5-5',
		'--intelligence',
		'medium',
		'--budget-usd',
		String(wave.budgetUsd),
		'--concurrency',
		String(wave.concurrency),
		'--goal',
		wave.goal,
		'--json'
	];
}
