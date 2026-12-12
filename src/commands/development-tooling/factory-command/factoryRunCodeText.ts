import { feedbackKey } from './factoryRunNavigationExamples';
import { checklistKey } from './factoryRunUiChecklist';
export const contractsKey = 'new target contracts';
function projectedValue(key: string, value: unknown) {
	if (key === 'png' && value !== '[attached image 1]') return undefined;
	if (key === 'responsivePng' && value !== '[attached image 2]') return undefined;
	return typeof value === 'string' && /iVBORw0KGgo|data:image\//i.test(value)
		? '[image omitted]'
		: value;
}
const reserved = new Set([
	checklistKey,
	feedbackKey,
	'navigation',
	contractsKey,
	'mandatory parts'
]);
const privateFacts = new Set([
	'prop declarations',
	'propDeclarations',
	'candidateFeedback',
	'candidate',
	'navigation feedback',
	'navigationFeedback',
	'navigation examples',
	'navigationExamples',
	'ui-part-code',
	'files',
	'mandatoryParts',
	'uiTheme',
	'source',
	'sourceCode',
	'visual fixture',
	'visualFixture',
	'visualFixtureSha256',
	'fixtureProps'
]);
// Only validated existing APIs and new target declarations may carry prop declarations.
export function codeFactText(facts: Record<string, unknown>) {
	const rows = [facts['target APIs'], facts[contractsKey]];
	const validated = new Set<unknown>(rows.flatMap((row) => (Array.isArray(row) ? row : [])));
	return JSON.stringify(
		facts,
		function (this: unknown, key: string, value: unknown) {
			if (this !== facts && reserved.has(key)) return undefined;
			if (privateFacts.has(key) || (key === 'props' && !validated.has(this))) return undefined;
			return projectedValue(key, value);
		},
		2
	);
}
