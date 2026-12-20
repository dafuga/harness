import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import {
	resolveFactoryConsumers,
	isWiredApiFactory
} from '../../src/lib/explorer/readFactoryMetadata';

for (const [name, route, source] of [
	['BackupServerFactory', '/admin/backup/verify', 'backup/backupRoutes'],
	['MergesServerFactory', '/sync/landing', 'protocol/areaLandingRoutes'],
	['ModelsServerFactory', '/sync/model-status/route', 'model-status/modelStatusRoutes']
] as const) {
	test(name + ' points to its Tracker caller', () => {
		const sourceFile = new URL(
			'../../../tracker-hub/src/lib/projects-sessions/' + source + '.ts',
			import.meta.url
		);
		const code = readFileSync(sourceFile, 'utf8');
		expect(code).toContain(route);
		expect(code).toMatch(new RegExp(name + '(?:\\.|\\()'));
		expect(isWiredApiFactory(name)).toBe(true);
		expect(resolveFactoryConsumers(name, 'hub-operations')).toContain(route);
	});
}
