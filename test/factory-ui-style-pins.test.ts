import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import {
	buildStyleGate,
	planStylePin,
	bindRunStyles
} from '../src/commands/development-tooling/factory-command/factoryUiStyleHost';
import type {
	FactoryRunConfig,
	FactoryRunContext
} from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

const config = 'packages/reports/src/configs/shared-primitives/appStyleTokensConfig.ts';
const sheet = 'packages/reports/src/lib/styles/app-tokens.css';
const scope = { appRoot: 'packages/hub/src', targetPaths: ['packages/hub/src/Tile.svelte'] };
const code = (path: string, width: number) =>
	JSON.stringify({
		files: [{ path, content: '<style>@media(max-width:' + width + 'px){p{display:block}}</style>' }]
	});

function catalog() {
	const root = repos.make();
	for (const file of [config, sheet]) mkdirSync(dirname(join(root, file)), { recursive: true });
	writeFileSync(join(root, config), readFileSync(config));
	writeFileSync(join(root, sheet), ':root{--hx-pin:1px;--hx-breakpoint-phone:560px}');
	git(root, 'add', 'packages');
	git(root, 'commit', '-qm', 'chore: pinned catalog');
	return { root, commit: git(root, 'rev-parse', 'HEAD') };
}

function drift(root: string) {
	writeFileSync(join(root, sheet), ':root{--hx-other:1px;--hx-breakpoint-phone:600px}');
	git(root, 'commit', '-qam', 'chore: unrelated newer catalog');
}

test.each(['hub', 'desktop', 'reports'])(
	'rechecks changed %s candidates against planCommit even after HEAD moves',
	(app) => {
		const { root, commit } = catalog();
		drift(root);
		const path = 'packages/' + app + '/src/Tile.svelte';
		const evidence = { 'prepared-targets': [{ path }], 'ui-part-code': code(path, 560) };
		const gate = buildStyleGate(root, commit, evidence);
		expect(
			gate.fields({ 'ui-part-code': 'forged', 'UI Style Catalog': {}, uiStyleCatalog: {} })
		).toEqual({});
		evidence['ui-part-code'] = code(path, 600);
		expect(() => gate.fields({})).toThrow();
		evidence['ui-part-code'] = 'malformed';
		expect(() => gate.fields({})).toThrow();
	}
);

test.each([
	'src/Tile.svelte',
	'packages/other/src/Tile.svelte',
	'packages/hub/src-copy/Tile.svelte'
])('does not impose a catalog on %s', (path) => {
	const gate = buildStyleGate('absent', 'absent', {
		'prepared-targets': [{ path }],
		'ui-part-code': code(path, 600)
	});
	expect(gate.fields({ part: 'Tile' })).toEqual({ part: 'Tile' });
});

test('plan pin uses the application repository and requires verified scope with stable HEAD', () => {
	const { root, commit } = catalog();
	const cfg = { root: 'absent', mock: false, spec: { name: 'UIPlanFactory' } } as FactoryRunConfig;
	const options = { applicationRoot: root, outDir: 'out', inputs: { applicationScope: scope } };
	expect(planStylePin({ ...cfg, mock: true }, options)).toBeUndefined();
	expect(planStylePin(cfg, { ...options, inputs: {} })).toBeUndefined();
	const pin = planStylePin(cfg, options);
	expect(pin).toEqual({ root, commit });
	const ctx = { bag: {}, paid: {} } as FactoryRunContext;
	expect(() => bindRunStyles(ctx, cfg, pin)).toThrow(/verified/);
	const verified = { ...ctx, scope: { scope } };
	bindRunStyles(verified, cfg, pin);
	expect(ctx.paid.uiStyleCatalog?.breakpoints).toEqual([560]);
	drift(root);
	expect(() => bindRunStyles(verified, cfg, pin)).toThrow(/HEAD/);
});
