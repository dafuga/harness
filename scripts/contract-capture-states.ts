import { realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { captureContractStates, type ThemeMode } from './contract-tester/captureStates';
import { parseUnitFilter } from './contract-tester/shadowRouter';

function parseThemes(raw?: string): ThemeMode[] | undefined {
	if (!raw) return undefined;
	const list = raw
		.split(',')
		.map((part) => part.trim())
		.filter((part): part is ThemeMode => part === 'light' || part === 'dark');
	return list.length > 0 ? list : undefined;
}

export async function runCaptureStatesCli(args: string[]): Promise<number> {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: {
			out: { type: 'string' },
			units: { type: 'string' },
			themes: { type: 'string' }
		}
	});
	if (positionals.length !== 1 || !values.out) {
		throw new Error(
			'Usage: bun scripts/contract-capture-states.ts <contractOrTasksDir> --out <dir> [--units <file|csv>] [--themes light,dark]'
		);
	}
	const root = await realpath(process.cwd());
	const summaries = await captureContractStates(root, positionals[0], values.out, {
		unitIds: parseUnitFilter(values.units),
		themes: parseThemes(values.themes)
	});
	console.log(JSON.stringify(summaries, null, 2));
	return summaries.some((s) => s.failed.length > 0) ? 1 : 0;
}

if (import.meta.main) {
	try {
		process.exitCode = await runCaptureStatesCli(process.argv.slice(2));
	} catch (error) {
		console.error(String(error));
		process.exitCode = 2;
	}
}
