import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	featureDeliveryApi,
	featureDeliveryPrefix,
	featureDeliveryReceiptKey,
	featureDeliverySchema,
	featureDeliverySource,
	featureDeliveryStages,
	featureDeliveryVideoKey
} from '../../src/core/projects-sessions/featureDelivery';

const digest = 'a'.repeat(64);
const receipt = (stage: 'dev' | 'staging' | 'live', durationSeconds = 20) => ({
	id: 'fakeitem123',
	project: 'Example Project',
	title: 'Synthetic delivery',
	at: '2026-11-20T10:30:45.123Z',
	stage,
	sha256: digest,
	durationSeconds
});

test('Accepts each documented delivery stage', () => {
	const inputs = [...featureDeliveryStages.map((stage) => receipt(stage)), receipt('live', 60)];
	const outputs = inputs.map((input) => featureDeliverySchema.safeParse(input));
	expect(outputs.every((output) => output.success)).toBe(true);
	expect(outputs.slice(0, 3).map((output) => output.success && output.data.stage)).toEqual(
		featureDeliveryStages
	);
	expect(outputs.map((output) => output.success && output.data.durationSeconds)).toEqual([
		20, 20, 20, 60
	]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-feature-delivery',
			symbol: 'featureDeliveryReceiptKey',
			state: 'accepts-each-documented-delivery-stage',
			evidence: 'examples-cases',
			file: 'accepts-each-documented-delivery-stage.json'
		},
		[{ name: 'valid receipt for each release stage', input: inputs, output: outputs }]
	);
});

test('Rejects unavailable metadata', () => {
	const inputs = [
		receipt('dev', 19),
		receipt('live', 61),
		{ ...receipt('dev'), stage: 'preview' },
		{ ...receipt('staging'), sha256: 'g'.repeat(64) },
		{ ...receipt('live'), extra: true }
	];
	const outputs = inputs.map((input) => featureDeliverySchema.safeParse(input).success);
	expect(outputs).toEqual([false, false, false, false, false]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-feature-delivery',
			symbol: 'featureDeliveryReceiptKey',
			state: 'rejects-unavailable-metadata',
			evidence: 'examples-cases',
			file: 'rejects-unavailable-metadata.json'
		},
		[{ name: 'out of range and malformed receipt metadata', input: inputs, output: outputs }]
	);
});

test('Sorts receipt keys newest first per project', () => {
	const project = 'Fictional Project / One';
	const older = { ...receipt('staging'), project, at: '2026-11-19T10:30:45.123Z' };
	const newer = {
		...receipt('live'),
		id: 'anotheritem456',
		project,
		at: '2026-11-20T10:30:45.123Z'
	};
	const prefix = featureDeliveryPrefix(project);
	const olderKey = featureDeliveryReceiptKey(older);
	const newerKey = featureDeliveryReceiptKey(newer);
	expect(prefix).toBe('feature-delivery/v1/Fictional%20Project%20%2F%20One/');
	expect(newerKey < olderKey).toBe(true);
	expect(newerKey.endsWith('-anotheritem456-live.json')).toBe(true);
	expect(olderKey.endsWith('-fakeitem123-staging.json')).toBe(true);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-feature-delivery',
			symbol: 'featureDeliveryReceiptKey',
			state: 'sorts-receipt-keys-newest-first-per-project',
			evidence: 'examples-cases',
			file: 'sorts-receipt-keys-newest-first-per-project.json'
		},
		[
			{
				name: 'project-scoped receipt keys for two delivery dates',
				input: { project, older, newer },
				output: { prefix, olderKey, newerKey }
			}
		]
	);
});

test('Derives video storage and viewing identifiers', () => {
	const input = { id: 'syntheticitem789', sha256: 'b'.repeat(64) };
	const videoKey = featureDeliveryVideoKey(input.id, input.sha256);
	const source = featureDeliverySource(input);
	expect(videoKey).toBe(`feature-delivery/videos/${input.id}/${input.sha256}.webm`);
	expect(source).toBe(`${featureDeliveryApi}?item=${input.id}&sha=${input.sha256}`);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-feature-delivery',
			symbol: 'featureDeliveryReceiptKey',
			state: 'derives-video-storage-and-viewing-identifiers',
			evidence: 'examples-cases',
			file: 'derives-video-storage-and-viewing-identifiers.json'
		},
		[{ name: 'video key for synthetic item and digest', input, output: videoKey }]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-feature-delivery',
			symbol: 'featureDeliveryReceiptKey',
			state: 'derives-video-storage-and-viewing-identifiers',
			evidence: 'examples-cases',
			file: 'derives-video-storage-and-viewing-identifiers.json'
		},
		[{ name: 'playback URL for synthetic item and digest', input, output: source }]
	);
});
