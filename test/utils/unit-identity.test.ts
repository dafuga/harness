import { UnitRegistryValidator } from '../../src/validators/UnitRegistryValidator';
import { indexFiles, unitOf } from '../support/memoryTree';
import { afterAll, expect, test } from 'vitest';
import {
	evidenceRequested,
	recordCapture
} from '../../src/utils/reports-media/record-capture/recordCapture';
import { unitIdentity } from '../../src/utils/development-tooling/classify-path/unitIdentity';
import { assertIdentityEntries } from './unitIdentityEntries';

test('unitIdentity derives kind and name from Harness scaffold folders', () => {
	const cases: Array<[string, string]> = [
		['src/services/AnalyticsService.ts', 'service.analytics'],
		[
			'src/utils/development-tooling/commandAction.ts',
			'function.development-tooling-command-action'
		],
		['src/core/files.ts', 'function.files'],
		['src/configs/downloadsConfig.ts', 'config.downloads'],
		['src/configs/downloads/transferConfig.ts', 'config.downloads-transfer'],
		['src/config/downloadsConfig.ts', 'config.downloads'],
		[
			'src/audit/development-tooling/adapters/antelopeDapp.ts',
			'audit.development-tooling-adapters-antelope-dapp'
		],
		['src/audit/development-tooling/adapters/cpp.ts', 'audit.development-tooling-adapters-cpp'],
		[
			'src/audit/development-tooling/adapters/python.ts',
			'audit.development-tooling-adapters-python'
		],
		['src/audit/development-tooling/adapters/rust.ts', 'audit.development-tooling-adapters-rust'],
		['src/components/EvidenceGrid.svelte', 'component.evidence-grid'],
		[
			'src/components/entity-contract/serviceMethods.ts',
			'function.entity-contract-service-methods'
		],
		['src/components/entity-contract/store.svelte.ts', 'function.entity-contract-store'],
		['src/routes/+page.svelte', 'page.root'],
		['src/routes/+page.server.ts', 'page.root'],
		['src/routes/reports/[id]/+page.svelte', 'page.reports-id'],
		['src/routes/+layout.svelte', 'layout.root'],
		['src/routes/api/reports/[id]/+server.ts', 'endpoint.api-reports-id'],
		['src/lib/styles/base.css', 'style.base'],
		['src/index.ts', 'entry.index'],
		['scripts/build-picker.ts', 'script.build-picker'],
		['db/seed-data/analytics-e2e.ts', 'seeder.analytics-e2e']
	];
	for (const [path, id] of cases) expect(unitIdentity(path)?.id).toBe(id);
	return assertIdentityEntries();
});

test('unitIdentity names route helpers by route path and Capacitor Swift by feature folder', () => {
	const cases: Array<[string, string | undefined]> = [
		['src/routes/api/hub-home/handleHome.ts', 'function.api-hub-home-handle-home'],
		['src/routes/api/push/pushPolicy.types.ts', 'function.api-push-push-policy-types'],
		['src/routes/browserApi.ts', 'function.browser-api'],
		['src/routes/api/sync/syncHttp.server.ts', 'function.api-sync-sync-http'],
		[
			'src/routes/api/[...path]/hub-api-controller/HubApiController.ts',
			'controller.api-path-hub-api-controller-hub-api'
		],
		['src/routes/api/replay-video/ReplayVideoService.ts', 'service.api-replay-video-replay-video'],
		[
			'src/routes/api/health/SiteReportNotFoundError.ts',
			'function.api-health-site-report-not-found-error'
		],
		['src/routes/api/health/Widget.svelte', undefined],
		['src/routes/api/health/env.d.ts', undefined],
		['ios/App/App/Remote/RemoteCache.swift', 'adapter.ios-remote'],
		['ios/App/App/Vault/Core/VaultStore.swift', 'adapter.ios-vault-core'],
		['ios/App/App/AppDelegate.swift', 'adapter.ios-app-delegate'],
		['ios/App/CapApp-SPM/Package.swift', 'adapter.ios-cap-app-spm'],
		['ios/App/CapApp-SPM/Sources/CapApp-SPM/CapApp-SPM.swift', 'adapter.ios-cap-app-spm'],
		['ios/App/App/Info.plist', undefined],
		['ios/Checks/Native/main.swift', undefined]
	];
	for (const [path, id] of cases) expect(unitIdentity(path)?.id, path).toBe(id);
	expect(unitIdentity('ios/App/App/Sealed/SealedKeys.swift', 'desktop')?.id).toBe(
		'desktop.adapter.ios-sealed'
	);
});

test('unitIdentity prefixes named workspaces and skips tests and unknown files', () => {
	expect(unitIdentity('src/services/ReportExportService.ts', 'reports')?.id).toBe(
		'reports.service.report-export'
	);
	expect(unitIdentity('test/services/analytics.test.ts')).toBeUndefined();
	expect(unitIdentity('README.md')).toBeUndefined();
	for (const file of ['HubAccountChecks.swift', 'Support.swift']) {
		expect(unitIdentity(`ios/Checks/Native/${file}`, 'desktop')?.id).toBe(
			'desktop.script.check-ios-native'
		);
	}
	expect(unitIdentity('ios/Checks/Native/fixture.json', 'desktop')).toBeUndefined();
	expect(unitIdentity('ios/Checks/Native/Support.swift', 'reports')).toBeUndefined();
});

/** Classify representative visual, support, service and route paths without filesystem I/O. */
afterAll(() => {
	if (!evidenceRequested()) return;
	const paths = [
		'src/components/EvidenceGrid.svelte',
		'src/components/entity-contract/serviceMethods.ts',
		'src/routes/+layout.ts',
		'src/routes/+page.svelte',
		'src/services/ReportExportService.ts'
	];
	const samples: number[] = [];
	let checksum = 0;
	for (let round = 0; round < 6; round++) {
		const started = performance.now();
		for (let iteration = 0; iteration < 1000; iteration++)
			for (const path of paths) checksum += unitIdentity(path, 'reports')?.id.length ?? 0;
		if (round > 0) samples.push((performance.now() - started) / (1000 * paths.length));
	}
	expect(checksum).toBeGreaterThan(0);
	const common = {
		unit: 'function.unit-identity',
		callable: 'unitIdentity',
		workload: 'visual-and-nonvisual-source-paths',
		target: 'module',
		samples: 25000
	};
	const measurements = [
		{
			...common,
			metric: 'latency-warm-ms',
			unitOfMeasure: 'ms',
			value: samples.sort((a, b) => a - b)[2],
			method:
				'Median per call from five batches of 1000 passes over five standard source paths after one warmup. Returned identities are consumed; filesystem and source parsing are excluded.'
		},
		{
			...common,
			samples: 1,
			metric: 'memory-bytes',
			unitOfMeasure: 'bytes',
			value: process.memoryUsage().heapUsed,
			method:
				'Used JavaScript heap of the whole Vitest worker after the classification workload; includes the test runner and shared code, not isolated classifier allocation.'
		}
	];
	recordCapture(
		{
			evidence: 'unit-identity-benchmark',
			state: 'source-path-kinds',
			kind: 'benchmark',
			file: 'unit-identity-benchmark.json',
			mediaType: 'application/json'
		},
		JSON.stringify({ measurements })
	);
});

test('public helper contracts require owned, categorized helper implementation files', async () => {
	const indexed = await indexFiles({
		'src/utils/slugify.ts': 'export function slugify(title: string) { return title.trim(); }'
	});
	const unit = unitOf(indexed, 'function.slugify');
	const helper = {
		name: 'slugify',
		source: 'src/utils/slugify.ts',
		inputs: [],
		output: 'string',
		pure: true as const,
		consumers: [],
		examples: [
			{ name: 'Trim a title', call: 'slugify(" title ")', input: [' title '], output: 'title' }
		]
	};
	const errors = (path: string, owned = true) =>
		new UnitRegistryValidator().validate(
			[
				{
					...unit,
					owns: { ...unit.owns, source: owned ? [path] : unit.owns.source },
					helperContracts: [{ ...helper, source: path }]
				}
			],
			new Set([path, ...unit.owns.source])
		);
	for (const path of [
		'src/utils/slugify.ts',
		'src/components/orders/slugify.ts',
		'src/helpers/slugify.ts'
	])
		expect(errors(path)).toContain(
			'function.slugify: slugify must be implemented under src/helpers/<responsibility>/'
		);
	expect(errors('src/helpers/orders/slugify.ts')).toEqual([]);
	expect(errors('src/helpers/orders/slugify.ts', false)).toContain(
		'function.slugify: slugify source must be owned by its registered module'
	);
});
