import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

test('every JSON file under designs/factories/*/*.json is valid JSON', () => {
	const root = join(process.cwd(), 'designs/factories');
	const bad: string[] = [];
	let count = 0;
	for (const entry of readdirSync(root, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const dir = join(root, entry.name);
		for (const file of readdirSync(dir)) {
			if (!file.endsWith('.json')) continue;
			count += 1;
			const full = join(dir, file);
			try {
				JSON.parse(readFileSync(full, 'utf8'));
			} catch (error) {
				bad.push(`${entry.name}/${file}: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
	}
	expect(count).toBeGreaterThan(0);
	expect(bad).toEqual([]);
});
