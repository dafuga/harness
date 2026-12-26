// @harness-uid u_gqqgholp7b
import { classifyTrackerTask, floorReasons, trackerTaskRoute } from './classifyTrackerTask';
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { hasExplicitModel, trackerExplicitModel } from './trackerExplicitModel';
import { trackerEscalation } from './trackerEscalation';
import { parseUnpinned } from './fixedTaskRoute';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import type { TrackerModelSelectionOptions } from './pickTrackerModel.types';
import { trackerMapEmberRoute } from './trackerMapEmberRoute';
import { trackerTaskType } from './trackerTaskType';

// Keep adjacent counts like "scripts 11, deploy 3." together when splitting instructions.
const deployCount = /(\b\d+),[ \t]*(deploy[ \t]+\d+\.?)(?=[ \t]*(?:,|$))/gim;
const deployAction =
	/^(?:please\s+)?(?:deploy\b(?!\s+(?:plans?|scripts?|docs?|logs?|checks?|tooling)\b)|(?:roll\s+(?:out|back)|promote|release)\b.+\b(?:to|on|in|from)\s+(?:the\s+)?(?:dev|preview|test|staging|pre[- ]?prod(?:uction)?|prod(?:uction)?)\b)/i;
const criticalWork =
	/\b(?:root[ -]cause|(?:debug|diagnose|fix|repair|implement|change|update|add|support)\b.*\b(?:launch(?:er| queue)|dispatch(?:er| queue)|landing (?:queue|code|pipeline))\b)/i;
const environmentDeployment =
	/^(?:dev|preview|test|staging|pre[- ]?prod(?:uction)?|prod(?:uction)?)\s+deploy(?:ment)?\b(?!\s+(?:plans?|scripts?|docs?|logs?|checks?|tooling)\b)/i;
const emberName = /^(?:ember|muse-ember-1\.1)(?::|$)/i;

export function trackerDeployItem(item: TrackerModelItem): boolean {
	if (trackerTaskType(item) === 'deploy' || trackerTaskRoute(item) === 'live-deploy') return true;
	return [item.submittedTitle ?? item.title, item.notes, item.brief].some((text) =>
		text
			?.replace(deployCount, '$1 $2')
			.split(/[\n;]+|,\s*|\band (?:then )?/i)
			.some((line) => {
				const action = line.trim().replace(/^(?:[-*]|\d+[.)])\s+/, '');
				return action
					.split(/:\s+/)
					.some((part) => deployAction.test(part) || environmentDeployment.test(part));
			})
	);
}

export function trackerEmberRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	options: TrackerModelSelectionOptions,
	previousModel?: string
) {
	if (options.taskTable?.defaultAstra) return astraSelection(item, ladder);
	const current = options.taskTable?.defaultEmber;
	const museModel = [item.model, previousModel].some((model) => emberName.test(model ?? ''));
	if (!current && !museModel) return undefined;
	const deploying = trackerDeployItem(item);
	const map = trackerMapEmberRoute(item, ladder, options, deploying);
	if (map) return map;
	const selection = deploying
		? {
				rung: parseUnpinned('opus:medium', ladder),
				reason: 'Deployment requires Claude Opus 5.5 medium'
			}
		: current && currentEmberSelection(item, ladder, options, previousModel);
	return selection ? { ...selection, kind: classifyTrackerTask(item) } : undefined;
}

function astraSelection(item: TrackerModelItem, ladder: TrackerModelRung[]) {
	const kind = classifyTrackerTask(item);
	const named = trackerExplicitModel(item, ladder, kind);
	const blocked = named && (named.rung.cli === 'muse' || /haiku/i.test(named.rung.model));
	if (named && (!blocked || !trackerDeployItem(item))) return named;
	return {
		kind,
		rung: parseUnpinned('gpt-6.3-astra:medium', ladder),
		reason: blocked
			? 'Ember and Haiku cannot deploy'
			: 'Astra medium is the default in model-status.md'
	};
}

function currentEmberSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{ cfg, evidence }: TrackerModelSelectionOptions,
	previousModel?: string
) {
	if (isComputerUse(item))
		return {
			rung: parseUnpinned('gpt-6.1-terra:medium', ladder),
			reason: 'Computer use requires Terra medium'
		};
	if (skipsEmberRoute(item)) return undefined;
	const failed = emberName.test(previousModel ?? '') || emberFailed(evidence);
	if (failed || superHard(item)) return strongerModel(ladder, { cfg, evidence }, failed);
	return item.model
		? undefined
		: {
				rung: parseUnpinned('muse-ember-1.1:max', ladder),
				reason: 'Ember is the default in model-status.md'
			};
}

function isComputerUse(item: TrackerModelItem) {
	return trackerTaskType(item) === 'computer-use' || trackerTaskRoute(item) === 'computer-use';
}

function skipsEmberRoute(item: TrackerModelItem) {
	return hasExplicitModel(item) || Boolean(item.model && !emberName.test(item.model));
}

function strongerModel(
	ladder: TrackerModelRung[],
	{ cfg, evidence }: TrackerModelSelectionOptions,
	failed: boolean
) {
	const next = trackerEscalation(evidence, { ladder, cfg, claudeOnly: false });
	return next
		? { rung: next.rung, reason: next.why }
		: {
				rung: parseUnpinned('opus:medium', ladder),
				reason: failed
					? 'Escalated after Ember failed on this item'
					: 'Super-hard work starts on Opus medium'
			};
}

function emberFailed(evidence: TrackerModelSelectionOptions['evidence']): boolean {
	if (!evidence) return false;
	return (
		evidence.failed.some(
			({ model, lost, outcome }) => !lost && outcome !== 'abandoned' && emberName.test(model)
		) || evidence.incidents.some((model) => emberName.test(model))
	);
}

function superHard(item: TrackerModelItem) {
	const type = trackerTaskType(item);
	return (
		type === 'hard' ||
		type === 'coordinator' ||
		criticalWork.test(item.title ?? '') ||
		floorReasons(item).some(
			(reason) =>
				reason === 'marked sensitive' ||
				(reason.startsWith('sensitive (') && reason !== 'sensitive (production/infra)')
		)
	);
}
