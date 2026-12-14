import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	buildPlainFallbackSummary,
	buildRealOperationFactoryCatalog,
	sanitizeOneSentence,
	toPlainWords,
	validatePlainSummary
} from '../src/commands/development-tooling/factory-command/v12ExplorerCatalog';

const ROOT = resolve(import.meta.dirname, '..');

describe('v12ExplorerCatalog (Hub operations + Build pipeline from designs/factories)', () => {
	test('builds Hub operations + Build pipeline with valid plainSummary and excludes legacy page-shaped factories', () => {
		const catalog = buildRealOperationFactoryCatalog(ROOT);
		expect(catalog.totalScanned).toBeGreaterThanOrEqual(50);
		expect(catalog.hubOperations.length).toBeGreaterThanOrEqual(31);
		expect(catalog.buildPipeline.length).toBeGreaterThanOrEqual(10);
		expect(catalog.factories.length).toBe(catalog.hubOperations.length + catalog.buildPipeline.length);
		expect(catalog.totalScanned).toBeGreaterThanOrEqual(catalog.factories.length + catalog.excluded.length);
		const names = new Set(catalog.factories.map((f) => f.id));
		expect(names.has('ReadTasks')).toBe(true);
		expect(names.has('SubmitAnswer')).toBe(true);
		expect(names.has('SubmitFeedback')).toBe(true);
		expect(names.has('OpenAgentChat')).toBe(true);
		expect(names.has('UIPlanFactory')).toBe(true);
		expect(names.has('BuildFactory')).toBe(true);
		// Legacy page-shaped factories are excluded with reasons
		expect(names.has('HomeFactory')).toBe(false);
		expect(names.has('TasksFactory')).toBe(false);
		expect(names.has('VaultFactory')).toBe(false);
		expect(names.has('HubTasksPageFactory')).toBe(false);
		expect(catalog.excluded.some((e) => e.name === 'HomeFactory' && e.reason === 'legacy-page-shaped-factory')).toBe(true);
		// Every single factory has a valid plainSummary (<=90 chars, ends with ., zero jargon, no local paths/secrets)
		for (const f of catalog.factories) {
			expect(f.title.length).toBeGreaterThan(2);
			expect(validatePlainSummary(f.summary), `${f.id}: ${f.summary}`).toBeNull();
		}
	});

	test('formats plain words and sanitizes local paths', () => {
		expect(toPlainWords('ReadOpenAsks')).toBe('Read questions waiting for you');
		expect(toPlainWords('UIBuildFactory')).toBe('UI build factory');
		expect(toPlainWords('SignInGoogle')).toBe('Sign in with Google');
		expect(sanitizeOneSentence('Reads /Users/alice/secret.json data. Extra sentence.', 'Read')).toBe('Reads data.');
		expect(validatePlainSummary('Nonvisual runtime ListProjects.')).toMatch(/jargon/);
		expect(validatePlainSummary('Cut off sentence...')).toMatch(/period/);
		expect(validatePlainSummary('Lists the projects you can open.')).toBeNull();
		const createSummary = buildPlainFallbackSummary(
			'CreateProject',
			'Create project',
			'Server-side operation that creates a project for the verified signed-in actor via projectsData.create({ name, repositoryId }).'
		);
		expect(validatePlainSummary(createSummary)).toBeNull();
		expect(createSummary.length).toBeLessThanOrEqual(90);
	});
});
