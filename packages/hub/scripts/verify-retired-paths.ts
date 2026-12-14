// Wave 2 "retired path" gate: scans cloudflare/ for SyncHubTables, hub_* tables, /api/sync/hub-tables, or "D1 table".
// Any hit fails the gate (RED).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

export interface RetiredPathHit {
	file: string;
	pattern: string;
	snippet: string;
}

const TEXT_EXTS = new Set(['.js', '.mjs', '.cjs', '.html', '.css', '.json', '.txt', '.svg', '.xml']);

const RETIRED_PATTERNS: ReadonlyArray<{ name: string; re: RegExp }> = [
	{ name: 'SyncHubTables', re: /SyncHubTables(?:Data)?/ },
	{ name: 'sync-hub-tables-route', re: /\/api\/sync\/hub-tables/ },
	{ name: 'hub_table', re: /\bhub_(?:tasks|needs_you|agents|reminders|scheduled|plans|quota|vault_requests|overview|sync)\b/i },
	{ name: 'D1 table', re: /\bD1\s+table\b/i }
];

export function scanRetiredPaths(cloudflareDir: string): { ok: boolean; filesScanned: number; hits: RetiredPathHit[] } {
	const hits: RetiredPathHit[] = [];
	let filesScanned = 0;
	if (!existsSync(cloudflareDir)) return { ok: false, filesScanned: 0, hits: [{ file: cloudflareDir, pattern: 'missing-dir', snippet: 'cloudflare/ directory not found' }] };

	const walk = (dir: string) => {
		for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
			const full = join(dir, ent.name);
			if (ent.isDirectory()) {
				walk(full);
				continue;
			}
			if (!ent.isFile() || !TEXT_EXTS.has(extname(ent.name).toLowerCase())) continue;
			filesScanned += 1;
			const content = readFileSync(full, 'utf8');
			const rel = relative(cloudflareDir, full);
			for (const { name, re } of RETIRED_PATTERNS) {
				const m = re.exec(content);
				if (m) {
					const start = Math.max(0, m.index - 24);
					const snippet = content.slice(start, m.index + m[0].length + 24).replace(/\s+/g, ' ').trim();
					hits.push({ file: rel, pattern: name, snippet });
				}
			}
		}
	};
	walk(cloudflareDir);
	return { ok: hits.length === 0, filesScanned, hits };
}

if (import.meta.main) {
	const cfDir = process.argv[2];
	if (!cfDir) {
		console.error('Usage: bun run packages/hub/scripts/verify-retired-paths.ts <cloudflareDir>');
		process.exit(2);
	}
	const result = scanRetiredPaths(cfDir);
	console.log(JSON.stringify(result, null, 2));
	if (!result.ok) process.exit(1);
}
