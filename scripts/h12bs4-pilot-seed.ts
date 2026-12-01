import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import seed from './h12bs4-pilot-seed.json';

export function seedPackageConfigs() {
	const result = Bun.spawnSync(['git', 'rev-parse', 'HEAD:packages']);
	if (result.exitCode !== 0 || result.stdout.toString().trim() !== seed.packagesTree) return;
	for (const pkg of seed.packages) {
		const relative = join('packages', pkg, '.svelte-kit');
		const original = join(seed.root, relative);
		if (existsSync(join(relative, 'tsconfig.json')) || !existsSync(join(original, 'tsconfig.json'))) continue;
		cpSync(original, relative, { recursive: true });
	}
}
