import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { commandLoaders } from '../../src/cli/commandLoaders';

describe('harness models scorecard CLI', () => {
	it('registers models command and prints deterministic MOCK scorecard table without network calls', async () => {
		const program = new Command();
		await commandLoaders.models(program);

		const lines: string[] = [];
		const origLog = console.log;
		console.log = (...args: unknown[]) => lines.push(args.map(String).join(' '));
		try {
			await program.parseAsync(['node', 'harness', 'models', 'scorecard', '--mock']);
		} finally {
			console.log = origLog;
		}

		const output = lines.join('\n');
		expect(output).toContain('MOCK');
		expect(output).toContain('arm/model');
		expect(output).toContain('neon-medium');
		expect(output).toContain('hydrogen-high');
	});

	it('outputs valid JSON in --mock --json mode and reads offline --runs-file + --quota-log', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'harness-scorecard-'));
		try {
			const runsPath = join(dir, 'runs.json');
			const quotaPath = join(dir, 'quota-log.txt');
			const base = Date.parse('2026-12-06T08:00:00.000Z');
			writeFileSync(
				runsPath,
				JSON.stringify([
					{
						id: 1,
						node: 'dcnuc3',
						item_id: 'i1',
						attempt: 1,
						rung: 'gemini-4-neon',
						cli: 'gemini',
						model: 'gemini-4-neon',
						effort: 'medium',
						ab_arm: 'neon-medium',
						kind: 'feature',
						state: 'finished',
						outcome: 'done',
						queued_at: base,
						started_at: base + 60_000,
						ended_at: base + 660_000,
						input_tokens: 120_000,
						output_tokens: 12_000,
						cache_read_tokens: 0,
						cache_write_tokens: 0,
						first_try_pass: 1
					}
				])
			);
			writeFileSync(
				quotaPath,
				[
					'2026-12-06T08:00:00Z gemini weekly_left=90%',
					'2026-12-06T08:30:00Z gemini weekly_left=88%'
				].join('\n')
			);

			const program = new Command();
			await commandLoaders.models(program);

			const lines: string[] = [];
			const origLog = console.log;
			console.log = (...args: unknown[]) => lines.push(args.map(String).join(' '));
			try {
				await program.parseAsync([
					'node',
					'harness',
					'models',
					'scorecard',
					'--runs-file',
					runsPath,
					'--quota-log',
					quotaPath,
					'--by-kind',
					'--json'
				]);
			} finally {
				console.log = origLog;
			}

			const parsed = JSON.parse(lines.join('\n')) as {
				mock: boolean;
				rows: { arm: string; donePct: number | null }[];
			};
			expect(parsed.mock).toBe(false);
			expect(parsed.rows).toHaveLength(1);
			expect(parsed.rows[0].arm).toBe('neon-medium');
			expect(parsed.rows[0].donePct).toBe(100);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
