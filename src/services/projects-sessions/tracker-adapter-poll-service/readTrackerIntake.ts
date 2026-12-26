// @harness-uid u_wlip653voz
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterAction,
	TrackerAdapterIntakeContext,
	TrackerAdapterIntakeRecord,
	TrackerAdapterReadQuery,
	TrackerGithubIssue
} from '../TrackerAdapterPollService.types';
import { applyTrackerIntakeEvents } from './applyTrackerIntakeEvents';
import { leftToOtherIntake } from './matchesWayfinderIssue';
import { assertTrackerPollActive } from './trackerAdapterPollError';
import { commitTrackerIntake, planTrackerIntake } from './commitTrackerIntake';
import { recordDuplicateIntake } from './trackerAdapterDuplicateIntake';
import {
	buildFlexityIssueHandling,
	followUpInstructions,
	isBuildFlexityTester,
	readGithubIntakeRecord
} from './githubIntakeRecord';
import { trackerTesterLogin } from './readTrackerCommentIntake';

export { readTrackerComments, trackerTesterLogin } from './readTrackerCommentIntake';
export async function readTrackerIssues(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	query: TrackerAdapterReadQuery,
	dryRun: boolean
) {
	const { repository, store, dependencies, policy } = context;
	const actions: TrackerAdapterAction[] = [];
	let events = 0;
	const seen = new Set<number>();
	for await (const issue of dependencies.provider.readIssues(source, query)) {
		assertTrackerPollActive(query.signal);
		if (seen.has(issue.id) || leftToOtherIntake(context, source, issue)) continue;
		seen.add(issue.id);
		let link = repository.link(source.id, String(issue.id));
		const options = {
			mapped: Boolean(link),
			backfill: query.backfill,
			signal: query.signal,
			titlePrefix: policy?.titlePrefix
		};
		const record = await readGithubIntakeRecord(source, issue, options, dependencies);
		assertTrackerPollActive(query.signal);
		if (!record) continue;
		if (!link) {
			record.acceptanceInstructions = issueAcceptance(context, source, issue);
			const action = planTrackerIntake(context, source, record);
			if (!dryRun) link = intakeIssue(context, source, record, action);
			actions.push(action);
		}
		if (link && !dryRun) events += applyTrackerIntakeEvents(repository, store, link, record);
	}
	return { actions, events };
}

function intakeIssue(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	record: TrackerAdapterIntakeRecord,
	action: TrackerAdapterAction
) {
	if (action.action === 'duplicate') return void recordDuplicateIntake(context, source, action);
	const link = commitTrackerIntake(context, source, record, action);
	action.item_id = link.item_id;
	return link;
}

function issueAcceptance(
	{ policy, repository }: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	issue: TrackerGithubIssue
): string | undefined {
	const rule = policy?.followUp;
	const key = String(issue.number);
	const protectedIssue = isBuildFlexityTester(source.target, issue.user?.login);
	const instructions =
		rule &&
		(protectedIssue ||
			trackerTesterLogin(rule, issue.user?.login) ||
			repository.hasFollowUp(source.id, key))
			? followUpInstructions(rule, key)
			: undefined;
	if (!protectedIssue) return instructions;
	return [instructions, 'Keep this issue open for Andriy.', buildFlexityIssueHandling]
		.filter(Boolean)
		.join('\n\n');
}
