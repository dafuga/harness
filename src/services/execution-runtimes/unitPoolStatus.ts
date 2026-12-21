import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

export const poolPart = z.object({
	id: z
		.string()
		.max(110)
		.regex(/^[\w .:@/-]+$/),
	role: z
		.string()
		.max(100)
		.regex(/^[\w .:@/-]+$/),
	status: z
		.string()
		.max(120)
		.regex(/^[\w .:@/-]+$/)
});
const report = z.object({
	activeTests: z.number().int().min(0).max(128),
	testSlotLimit: z.number().int().min(1).max(128),
	testParts: z.array(poolPart).max(20)
});
export const statusFile = (home = homedir()) =>
	join(home, '.local/state/harness/test-units/status.json');
export function readUnitPool(home = homedir(), now = Date.now()) {
	try {
		const path = statusFile(home);
		const stat = statSync(path);
		if (now - stat.mtimeMs > 30000 || stat.size > 16000) return {};
		return report.parse(JSON.parse(readFileSync(path, 'utf8')));
	} catch {
		return {};
	}
}
