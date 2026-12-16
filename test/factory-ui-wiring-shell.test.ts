import { test, expect } from 'vitest';
import { withTempRepo } from './support/temporary';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRun';
import {
	ready,
	shellBadSources,
	shellBindings,
	shellExampleSource,
	shellInventory,
	shellPath,
	shellWave,
	source,
	states,
	wave
} from './support/factories/factoryUiWiringFixture';

test('shell prompt and strict validator keep the nested slot, exact routes and active pathname', () =>
	withTempRepo((repo) => {
		ready(repo.root);
		const plan = planUi(repo.root, 'HubPagesShell', shellInventory, {
			bindings: shellBindings,
			states
		});
		expect(plan.issues).toEqual([]);
		const example = shellExampleSource();
		const prompt = buildInstructions(plan, false);
		expect(prompt).toContain('Example for ' + shellPath + ':\n' + example);
		expect(prompt).toContain('{@render children?.()}');
		expect(verifyUi(plan, shellWave(example))).toEqual([]);
		const typeImport = "import type { HubPagesShellProps } from './HubPagesShell.types';";
		expect(
			verifyUi(
				plan,
				shellWave(
					example.replace(
						typeImport,
						"import { type HubPagesShellProps } from './HubPagesShell.types';"
					)
				)
			)
		).toEqual([]);
		for (const bad of shellBadSources(example))
			expect(verifyUi(plan, shellWave(bad)), bad).not.toEqual([]);
		const cart = ready(repo.root);
		const cartSlot = source
			.replace('let {openCart,total}', 'let {openCart,total,children}')
			.replace('</script>', '</script>{@render children?.()}');
		expect(verifyUi(cart, wave(cartSlot))).not.toEqual([]);
	}));
