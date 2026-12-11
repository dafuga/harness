import type { Page } from '@playwright/test';
import { coreStates } from './explorerCoreStates';
import { screenStates } from './explorerScreens';
import { searchStates } from './explorerSearch';
import { shellStates } from './explorerShells';

/**
 * How each state of the explorer scenario is reached in the synthetic history. Every state is a
 * real address of the explorer; none is put together from parts of another revision.
 */
const asked = new Map<string, string>();
/** The address the latest reach of a state asked for. */
export const askedFor = (state: string) => {
	return asked.get(state) ?? '';
};

/** The states whose flow is also recorded as end-to-end evidence, with what each must find. */
export const explorerFlows: Record<string, { expects: string; source?: boolean }> = {
	pages: { expects: 'Wait for the Pages catalog' },
	contract: { expects: 'Wait for the contract fields at the branch tip' },
	'contract-commit': { expects: 'Wait for the contract fields at the selected commit' },
	'contract-example': { expects: 'Open an example from the branch tip contract table' },
	'contract-example-commit': { expects: 'Open an example from the selected commit contract table' },
	function: { expects: 'Wait until the behaviour of the function is compared with its parent' },
	history: { expects: 'Wait for the commits that changed the function' },
	gap: { expects: 'Wait for the mark of a function nobody verified' },
	missing: { expects: 'Wait for the notice that the entity is absent' },
	source: { expects: 'Wait for the source ownership that was asked for', source: true },
	'shell-redirect': {
		expects: 'Wait for the layout under Layouts, with the source that was asked for',
		source: true
	}
};

const reaches: Record<string, (page: Page) => Promise<void>> = {
	...coreStates,
	...screenStates,
	...shellStates,
	...searchStates
};

/** Each state, reached through one address that is kept so its flow can say what was asked. */
export const explorerStates: Record<string, (page: Page) => Promise<void>> = Object.fromEntries(
	Object.entries(reaches).map(([state, reach]) => [
		state,
		async (page: Page) => {
			const asking = (request: { url(): string; isNavigationRequest(): boolean }) => {
				if (request.isNavigationRequest() && !asked.has(`pending ${state}`)) {
					const url = new URL(request.url());
					asked.set(`pending ${state}`, url.pathname + url.search);
				}
			};
			asked.delete(`pending ${state}`);
			page.on('request', asking);
			await reach(page);
			page.off('request', asking);
			asked.set(state, asked.get(`pending ${state}`) ?? '');
		}
	])
);
