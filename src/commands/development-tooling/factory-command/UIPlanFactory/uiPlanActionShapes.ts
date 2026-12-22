import type { FactoryActionShape } from '../factoryActionShapes.types';

const shape = (takes: string[], returns: string[]): FactoryActionShape => ({ takes, returns });

/** What UIPlanFactory's live outside actions take and return. */
export const UI_PLAN_ACTION_SHAPES: Record<string, FactoryActionShape> = {
	'crop-data:read': shape(
		['target', 'crops?', 'inventory?', 'shared?'],
		['crops', 'parts', 'records']
	),
	'crop-data:write': shape(['target', 'records'], ['written']),
	'wiring-files:read': shape(
		['page', 'planPath?', 'inventory?', 'sections?', 'shared?'],
		['page', 'controls', 'factories', 'earlier']
	),
	'wiring-files:write': shape(['page', 'planPath?', 'bindings'], ['path', 'bindings'])
};

/** The general actions behind the names UIPlanFactory's design uses. */
export const UI_PLAN_FAMILY_SHAPES: Record<string, FactoryActionShape> = {
	'tracker.read-review': shape(['item'], ['content']),
	'filesystem.read-design-manifest': shape(['path'], ['content']),
	'playwright.launch': shape(['html', 'width?'], ['png', 'format']),
	'ai.call': shape(['prompt', 'model?', 'budgetUsd?'], ['ok', 'output', 'costUsd']),
	'filesystem.write-plan': shape(['path', 'content', 'encoding?'], ['ok', 'path']),
	'git.commit': shape(['paths', 'message?'], ['commit']),
	'git.push-registry': shape(['ref', 'remote?'], ['ok', 'ref']),
	'git.push-build-plans': shape(['ref', 'remote?'], ['ok', 'ref']),
	'tracker.flag-review': shape(['item', 'body'], ['ok', 'item'])
};
