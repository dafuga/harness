import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
	factoriesUsingModule,
	findFactoryModule,
	listFactoryModules
} from '../src/workflows/factory-line/modules/factoryModules';
import { moduleOrderProblem } from '../src/workflows/factory-line/modules/moduleOrder';

const root = fileURLToPath(new URL('../../../', import.meta.url));

describe('factory module library', () => {
	it('lists each module once with a file that exists', () => {
		const modules = listFactoryModules();
		expect(new Set(modules.map((entry) => entry.name)).size).toBe(modules.length);
		for (const entry of modules) expect(existsSync(root + entry.file), entry.name).toBe(true);
		expect(findFactoryModule('check')).toBeUndefined();
	});
	it('reads the factories using a module from their imports', () => {
		const sources = {
			B: "import { respond } from '@dafuga01/factory-runtime/modules/respond';",
			A: "import { respond } from '@dafuga01/factory-runtime/modules/respond';",
			C: '// mentions respond only'
		};
		expect(factoriesUsingModule('respond', sources)).toEqual(['A', 'B']);
		expect(factoriesUsingModule('unknown', sources)).toEqual([]);
	});
	it('fails a server line that acts before any guard', () => {
		expect(moduleOrderProblem(['respond', 'send-command'])).toContain('send-command');
		expect(moduleOrderProblem(['send-command', 'check-access'])).toContain('send-command');
		expect(moduleOrderProblem(['verify-signature', 'apply-change-once'])).toBeUndefined();
		expect(moduleOrderProblem(['check-access', 'reserve-limit'])).toBeUndefined();
	});
});
