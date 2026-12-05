import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { indexFiles, unitOf } from '../../support/memoryTree';
import { unitsConfigSchema } from '../../../src/core/development-tooling/unitsConfig';
import { classifyPath } from '../../../src/utils/development-tooling/classify-path/classifyPath';
import type { ComponentManifest } from '../../../src/core/unitTypes';

const routeFiles = {
	'src/routes/api/hub-home/+server.ts': 'export async function GET() { return new Response(); }',
	'src/routes/api/hub-home/handleHome.ts': 'export function handleHome() { return 1; }',
	'src/routes/api/hub-home/homePolicy.ts': 'export function homePolicy() { return 2; }',
	'src/routes/api/hub-home/homePolicy.types.ts': 'export interface HomePolicy { id: string }'
};

const swiftFiles = {
	'ios/App/App/Remote/RemotePlugin.swift': 'final class RemotePlugin {}',
	'ios/App/App/Remote/TrackerReplicaStore.swift': 'final class TrackerReplicaStore {}',
	'ios/App/App/Sealed/SealedKeys.swift': 'enum SealedKeys {}',
	'ios/App/App/Sealed/SealedFrame.swift': 'enum SealedFrame {}'
};

/** Route helpers become their own units beside the endpoint; Swift groups per feature folder. */
test('units index registers route helpers and Capacitor Swift feature folders', async () => {
	const first = await indexFiles({
		'src/routes/api/hub-home/+server.ts': routeFiles['src/routes/api/hub-home/+server.ts']
	});
	const remote: ComponentManifest = {
		...unitOf(first, 'endpoint.api-hub-home'),
		id: 'adapter.ios-remote',
		kind: 'adapter',
		owns: { source: ['ios/App/App/Remote/RemotePlugin.swift'], symbols: [] }
	};
	const indexed = await indexFiles({ ...routeFiles, ...swiftFiles }, [remote]);
	expect(indexed.result.added).toEqual([
		'adapter.ios-sealed',
		'endpoint.api-hub-home',
		'function.api-hub-home-handle-home',
		'function.api-hub-home-home-policy'
	]);
	expect(unitOf(indexed, 'endpoint.api-hub-home').owns.source).toEqual([
		'src/routes/api/hub-home/+server.ts'
	]);
	expect(unitOf(indexed, 'function.api-hub-home-home-policy').owns.source).toEqual([
		'src/routes/api/hub-home/homePolicy.ts',
		'src/routes/api/hub-home/homePolicy.types.ts'
	]);
	expect(unitOf(indexed, 'adapter.ios-remote').owns.source, 'a new file joins its folder').toEqual([
		'ios/App/App/Remote/RemotePlugin.swift',
		'ios/App/App/Remote/TrackerReplicaStore.swift'
	]);
	expect(unitOf(indexed, 'adapter.ios-sealed').owns.source).toEqual([
		'ios/App/App/Sealed/SealedFrame.swift',
		'ios/App/App/Sealed/SealedKeys.swift'
	]);
	const again = await indexFiles({ ...routeFiles, ...swiftFiles }, indexed.result.manifests);
	expect(again.result.added, 'indexing stays idempotent').toEqual([]);
	expect(again.result.updated).toEqual([]);
});

test('the repository classifies its native iOS check programs as tests', () => {
	const root = resolve(import.meta.dirname, '../../..');
	const config = unitsConfigSchema.parse(
		JSON.parse(readFileSync(resolve(root, 'harness.units.json'), 'utf8'))
	);
	for (const path of [
		'packages/desktop/ios/Checks/Native/main.swift',
		'packages/desktop/ios/Checks/SealedInterop/InteropVerify.swift'
	])
		expect(classifyPath(path, config).classification, path).toBe('test');
	expect(
		classifyPath('packages/desktop/ios/App/App/Sealed/SealedKeys.swift', config)
	).toMatchObject({ classification: 'source', identity: { id: 'desktop.adapter.ios-sealed' } });
});
