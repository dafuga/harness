import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { appSettings } from '../../../src/commands/development-tooling/build-command/buildAppSettings';
import { readThemeTokens } from '../../../src/commands/development-tooling/build-command/buildThemeTokens';
import { discoverRepoModules } from '../../../src/commands/development-tooling/build-command/moduleCatalog';
import { withTempRepo } from '../../support/temporary';

const named = {
	app: {
		package: 'apps/web',
		modules: ['apps/web/src', 'libs/common/src/'],
		pageHeaders: [{ artboard: 'designs/requests/Desktop.html', element: 'header.bar' }]
	}
};

describe('the app harness.build.json names for a build', () => {
	test('a project that names none has no package, module folders or page headers', () => {
		const none = { modules: [], pageHeaders: [] };
		expect(appSettings(undefined)).toEqual(none);
		expect(appSettings(JSON.stringify({ registry: { branch: 'main' } }))).toEqual(none);
	});

	test('reads the named app, each module folder ending in a slash', () => {
		expect(appSettings(JSON.stringify(named))).toEqual({
			...named.app,
			modules: ['apps/web/src/', 'libs/common/src/']
		});
	});

	test('refuses a page header that is not written as tag.class', () => {
		const header = { artboard: 'designs/requests/Desktop.html', element: '.bar' };
		const text = JSON.stringify({ app: { pageHeaders: [header] } });
		expect(() => appSettings(text)).toThrow();
	});

	test('reads no theme when no target is given and no app package is named', async () => {
		await withTempRepo(async ({ root }) => {
			expect(await readThemeTokens(root)).toBeUndefined();
		});
	});

	test('offers modules from the named folders, the shared folder first', async () => {
		await withTempRepo(async ({ root, git }) => {
			const write = (path: string) => {
				mkdirSync(dirname(join(root, path)), { recursive: true });
				writeFileSync(join(root, path), 'export const value = 1;\n');
			};
			for (const path of [
				'apps/web/src/lib/inboxStore.ts',
				'libs/common/src/inboxClient.ts',
				'src/services/inboxService.ts',
				'packages/hub/src/lib/inboxFeed.ts'
			])
				write(path);
			writeFileSync(join(root, 'harness.build.json'), JSON.stringify(named));
			git('add', '-A');
			git('commit', '-q', '-m', 'chore: fixture modules');
			const catalog = await discoverRepoModules(root, 'InboxPage');
			expect(catalog.entries.map((entry) => entry.path)).toEqual([
				'libs/common/src/inboxClient.ts',
				'apps/web/src/lib/inboxStore.ts'
			]);
		});
	});
});
