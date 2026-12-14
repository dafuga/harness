import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	buildRealOperationFactoryCatalog,
	sanitizeOneSentence,
	toPlainWords
} from '../src/commands/development-tooling/factory-command/v12ExplorerCatalog';

const ROOT = resolve(import.meta.dirname, '..');

describe('v12ExplorerCatalog (real one-operation factories from designs/factories)', () => {
	test('builds one-operation Hub factories from repo contracts and excludes legacy page-shaped and CLI meta factories', () => {
		const catalog = buildRealOperationFactoryCatalog(ROOT);
		expect(catalog.totalScanned).toBeGreaterThanOrEqual(50);
		expect(catalog.factories.length).toBeGreaterThanOrEqual(28);
		const names = new Set(catalog.factories.map((f) => f.id));
		expect(names.has('ReadTasks')).toBe(true);
		expect(names.has('SubmitAnswer')).toBe(true);
		expect(names.has('SubmitFeedback')).toBe(true);
		expect(names.has('OpenAgentChat')).toBe(true);
		// Legacy page-shaped and CLI meta factories are excluded with reasons
		expect(names.has('HomeFactory')).toBe(false);
		expect(names.has('TasksFactory')).toBe(false);
		expect(names.has('VaultFactory')).toBe(false);
		expect(names.has('HubTasksPageFactory')).toBe(false);
		expect(names.has('UIPlanFactory')).toBe(false);
		expect(catalog.excluded.some((e) => e.name === 'HomeFactory' && e.reason === 'legacy-page-shaped-factory')).toBe(true);
		expect(catalog.excluded.some((e) => e.name === 'UIPlanFactory' && e.reason === 'cli-pipeline-meta-factory')).toBe(true);
		// No local paths or secrets leak into summaries
		for (const f of catalog.factories) {
			expect(f.title.length).toBeGreaterThan(2);
			expect(f.summary.length).toBeGreaterThan(5);
			expect(f.summary).not.toMatch(/\/Users\/|\/private\/|sk-|ghp_|AKIA/);
		}
	});

	test('formats plain words and sanitizes local paths', () => {
		expect(toPlainWords('ReadOpenAsks')).toBe('Read open asks');
		expect(sanitizeOneSentence('Reads /Users/alice/secret.json data. Extra sentence.', 'Read')).toBe('Reads data.');
	});
});
