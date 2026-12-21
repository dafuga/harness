// @harness-uid u_cl6bcquaab
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findFactoryModule, listFactoryModules } from '../../src/modules/factoryModules';

const root = fileURLToPath(new URL('../../../../', import.meta.url));

describe('factory module library', () => {
	it('lists each module once, with a file that exists and the factories using it', () => {
		const modules = listFactoryModules();
		expect(new Set(modules.map((entry) => entry.name)).size).toBe(modules.length);
		for (const entry of modules) {
			expect(existsSync(resolve(root, entry.file)), entry.name).toBe(true);
			expect(entry.factories.length).toBeGreaterThan(0);
		}
	});
	it('looks a module up by name and returns nothing for an unknown one', () => {
		expect(findFactoryModule('read-hub-json')?.factories).toContain('PlatformsFactory');
		expect(findFactoryModule('read-hub')).toBeUndefined();
	});
});
