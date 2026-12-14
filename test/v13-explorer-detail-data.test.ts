import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	buildV13FactoryDetails,
	buildV13PartGallery,
	readV13PartContractFromPin
} from '../src/commands/development-tooling/factory-command/v13ExplorerDetailData';

const ROOT = resolve(import.meta.dirname, '..');

describe('v13ExplorerDetailData', () => {
	test('builds real gallery via buildExplorerGallery from accepted receipt proof-artifacts with honest missing slots', async () => {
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
		expect(populatedDesktop?.build).toBe('024557:c9e88308555d');
		expect(populatedDesktop?.capturedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

		const missingSlot = gallery.find((g) => g.state === 'nonexistent-state' && g.device === 'phone');
		expect(missingSlot?.missing).toBe(true);
		expect(missingSlot?.note).toContain('No TestFactory capture recorded');
	});

	test('builds honest ProjectFactoryDetail for all 41 real factories without inventing missing fields', () => {
		const manifestPath = resolve(ROOT, 'packages/hub/src/lib/generated/partPreviewManifest.json');
		const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
		const { details, missingSummary } = buildV13FactoryDetails(ROOT, manifest);
		expect(details.length).toBe(41);
		const readTasks = details.find((d) => d.id === 'ReadTasks');
		expect(readTasks).toBeDefined();
		expect(readTasks!.steps[0]?.placement).toBe('server');
		expect(readTasks!.steps[0]?.request).toBe('GET /api/tasks');
		expect(readTasks!.steps[0]?.inputs).toContain('status');
		expect(readTasks!.steps[0]?.outputs).toContain('tasks');
		expect(readTasks!.preview).toBeNull();
		expect(readTasks!.missingInSource).toContain('preview');

		const buildFactory = details.find((d) => d.id === 'BuildFactory');
		expect(buildFactory?.preview).not.toBeNull();
		expect(typeof missingSummary.preview).toBe('number');
	});
});
