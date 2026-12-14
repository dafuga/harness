import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	buildV13FactoryDetails,
	buildV13PartGallery,
	parseComponentContractFromReceipt,
	readV13PartContractFromPin,
	validateV13DetailData
} from '../src/commands/development-tooling/factory-command/v13ExplorerDetailData';
import { parseVerifiedReceipt } from '../src/commands/development-tooling/factory-command/v7PreviewReceipt';

const ROOT = resolve(import.meta.dirname, '..');

describe('v13ExplorerDetailData', () => {
	test('builds real gallery via buildExplorerGallery with readable build label and rawBuildId', async () => {
		const receiptPath = resolve(ROOT, 'output/ember/opus/builds/024557/Agents/run-receipt.json');
		if (!existsSync(receiptPath)) return;
		const contract = readV13PartContractFromPin(ROOT, 'Agents');
		const { gallery } = await buildV13PartGallery({
			receiptPath,
			partName: 'HubAgentsPage',
			buildId: '024557:c9e88308555d',
			declaredStates: [...contract.states, { id: 'nonexistent-state', title: 'Nonexistent state' }]
		});
		const populatedDesktop = gallery.find((g) => g.state === 'populated' && g.device === 'desktop');
		expect(populatedDesktop?.missing).toBe(false);
		expect(populatedDesktop?.build).toMatch(/^Build of /);
		expect(populatedDesktop?.rawBuildId).toBe('024557:c9e88308555d');
		expect(populatedDesktop?.capturedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

		const missingSlot = gallery.find((g) => g.state === 'nonexistent-state' && g.device === 'phone');
		expect(missingSlot?.missing).toBe(true);
	});

	test('builds honest ProjectFactoryDetail for all 41 real factories with non-empty step names and passes data gate', () => {
		const manifestPath = resolve(ROOT, 'packages/hub/src/lib/generated/partPreviewManifest.json');
		const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
		const { details } = buildV13FactoryDetails(ROOT, manifest);
		expect(details.length).toBe(41);
		const readTasks = details.find((d) => d.id === 'ReadTasks');
		expect(readTasks?.steps[0]?.name).toBe('Read tasks');
		expect(readTasks?.steps[0]?.apiRequest).toBe('GET /api/tasks');
		expect(readTasks?.steps[0]?.placement).toBe('server');

		// Data gate must be RED on broken data (empty step name / empty type)
		const badErrors = validateV13DetailData({
			factories: [{ id: 'Broken', name: 'Broken', steps: [{ name: '', step: '', apiRequest: '', placement: '' }] }],
			components: [{ id: 'BadComp', title: 'BadComp', inputs: [{ name: 'x', type: '', description: '' }], outputs: [], states: [] }]
		});
		expect(badErrors.length).toBeGreaterThanOrEqual(5);

		// Data gate must be GREEN on all 41 real factories
		expect(validateV13DetailData({ factories: details })).toEqual([]);
	});

	test('parses real component props (name, type, description or "not described") from receipt .types.ts', () => {
		const shellReceipt = resolve(ROOT, 'output/ember/opus/builds/000005/HubPagesShell/run-receipt.json');
		if (!existsSync(shellReceipt)) return;
		const parsed = parseVerifiedReceipt('HubPagesShell', shellReceipt, '000005', true);
		expect(parsed).not.toBeNull();
		const contract = parseComponentContractFromReceipt(parsed!.files, 'HubPagesShell');
		expect(contract.inputs.length + contract.outputs.length).toBeGreaterThan(0);
		expect(contract.inputs.some((r) => r.name === 'pathname' && r.type.length > 0)).toBe(true);
		expect(validateV13DetailData({ components: [{ id: 'HubPagesShell', title: 'Hub pages shell', ...contract, states: [{ name: 'populated', title: 'Populated' }] }] })).toEqual([]);
	});
});
