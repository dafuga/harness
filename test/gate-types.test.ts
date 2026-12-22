import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('type checks', () => {
	const tsc = ['x', 'tsc', '--noEmit', '-p', 'tsconfig.json'];
	expect(() => execFileSync('bun', tsc, { stdio: 'pipe' })).not.toThrow();
}, 600_000);
