import { expect, test } from 'vitest';
import { templateFor, templates } from '../scripts/contract-pipeline/stepTemplates';

test('a stylesheet and a SQL migration start from their own templates, by file name', () => {
	expect(templateFor('packages/hub/src/lib/styles/hub-list.css', 'hub.style.hub-list')).toBe(
		'style'
	);
	expect(
		templateFor('packages/hub/db/migrations/0002-rate-limits.sql', 'hub.migration.0002-rate-limits')
	).toBe('migration');
	// The file decides before the kind: no unit id, or the id of another kind, changes nothing.
	expect(templateFor('src/lib/styles/base.css')).toBe('style');
	expect(templateFor('db/migrations/0001-first.sql', 'hub.script.migrate')).toBe('migration');
});

test('the module kind chooses the template for a file whose name decides nothing', () => {
	expect(templateFor('src/lib/styles/tokens.pcss', 'reports.style.tokens')).toBe('style');
	expect(templateFor('db/migrations/0003-grants', 'hub.migration.0003-grants')).toBe('migration');
	// A script file is never given a stylesheet or SQL shape, and the earlier file rules still win.
	expect(templateFor('src/lib/styles/tokens.ts', 'reports.style.tokens')).toBe('function');
	expect(templateFor('db/migrations/0003-grants.mjs', 'hub.migration.0003-grants')).toBe(
		'function'
	);
	expect(templateFor('src/lib/styles/tokens.types.ts', 'reports.style.tokens')).toBe('types');
	expect(templateFor('src/lib/styles/Tokens.svelte', 'reports.style.tokens')).toBe('component');
	// The kinds that had a template keep it.
	expect(templateFor('src/services/Pairing.ts', 'remote.service.pairing')).toBe('class');
	expect(templateFor('src/limits.ts', 'cli.config.limits')).toBe('config');
	expect(templateFor('src/parse.ts', 'cli.function.parse')).toBe('function');
});

test('the style skeleton is CSS that names tokens and the migration skeleton is SQL with a rollback', () => {
	const { style, migration } = templates;
	expect(style).toMatch(/^\/\* /);
	expect(style).toContain('var(--hx-');
	expect(style).toContain('@media (max-width:');
	expect(style).toContain('@import');
	expect(style).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|export |import \{/i);
	expect(migration).toMatch(/^-- /);
	expect(migration).toContain('CREATE TABLE IF NOT EXISTS');
	expect(migration).toContain('CREATE INDEX IF NOT EXISTS');
	expect(migration).toMatch(/\n-- Rollback: /);
	expect(migration).not.toMatch(/export |import |\/\/ /);
	// Skeletons, not modules: a few lines each, with the contract named as the source of the rest.
	for (const shape of [style, migration]) {
		expect(shape.split('\n').length).toBeLessThanOrEqual(12);
		expect(shape).toContain('the contract');
	}
});
