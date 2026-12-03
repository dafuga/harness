// @harness-uid u_3rvpzml4j7
// @harness-uid u_ask0tr4ns1
import { chosenTrackerAskOption } from './trackerAskOptions';
import { trackerItemError } from './trackerItemError';
import { deliveryReviewKind } from './trackerDeliveryReview';
import { trackerReviewScreenshot } from './trackerReviewScreenshot';
import { storedTrackerAttachments } from './storedTrackerAttachments';
import { trackerResolveItem } from './trackerResolveItem';
import type {
	TrackerItemChange,
	TrackerItemMutationContext,
	TrackerItemSnapshot
} from './planTrackerItemMutation.types';
import type { TrackerItemInput } from './normalizeTrackerItemFields.types';

/** What a new question stores about its choices: the new ones, or none when it replaces the ask. */
function trackerAskChoiceFields(
	item: TrackerItemSnapshot,
	body: TrackerItemInput
): TrackerItemInput {
	const command = commandFields(item, body);
	if (body.options !== undefined) {
		const attached = attachmentFields(item, body);
		const choices = { options: body.options, confirm: body.confirm ?? null };
		return { ...choices, ...attached, ...command, ...clearedChoice(item) };
	}
	if (body.question) return { ...clearedAsk(item), ...attachmentFields(item, body), ...command };
	return command;
}

function commandFields(item: TrackerItemSnapshot, body: TrackerItemInput): TrackerItemInput {
	if (body.ask_host != null && body.ask_command == null)
		throw trackerItemError('host requires a command');
	if (body.ask_command !== undefined)
		return { ask_command: body.ask_command, ask_host: body.ask_host ?? null };
	return body.question || body.options !== undefined ? clearedCommand(item) : {};
}

function clearedCommand(item: TrackerItemSnapshot): TrackerItemInput {
	return item.ask_command || item.ask_host ? { ask_command: null, ask_host: null } : {};
}

/** A new ask keeps only the documents sent with it. */
function attachmentFields(item: TrackerItemSnapshot, body: TrackerItemInput): TrackerItemInput {
	if (body.attachments === undefined && !item.attachments) return {};
	// Stored verbatim: the item write has already validated and packed them.
	return storedTrackerAttachments(body.attachments);
}

/** Clear the old ask's choices, but only when it had some, so plain items write nothing extra. */
function clearedAsk(item: TrackerItemSnapshot): TrackerItemInput {
	return {
		...(item.options || item.confirm ? { options: null, confirm: null } : {}),
		...(item.attachments ? { attachments: null, attachment_docs: null } : {}),
		...clearedCommand(item),
		...clearedChoice(item)
	};
}

function clearedChoice(item: TrackerItemSnapshot): TrackerItemInput {
	return item.answer_option ? { answer_option: null } : {};
}

function assertDeliveryReviewAnswer(item: TrackerItemSnapshot, body: TrackerItemInput): void {
	const review = deliveryReviewKind(item.question);
	if (
		body.review_question !== undefined &&
		(body.review_question !== item.question || !item.needs_daniel || item.resolved)
	)
		throw trackerItemError(
			'The delivery review changed. Open the latest version before voting.',
			409
		);
	if (review && body.option === 2)
		throw trackerItemError('Include a comment when requesting changes', 409);
}

/** Answer an ask by tapping one of its options, or with free text ("Other"). */
function trackerAnswerItem(
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
): TrackerItemChange {
	assertDeliveryReviewAnswer(item, body);
	if (body.option === undefined) return answerWithText(item, body, context);
	if (body.review_screenshot)
		throw trackerItemError('A screenshot goes with a written request for changes');
	const { index, option } = chosenTrackerAskOption(item.options, body.option);
	if (item.confirm && body.confirmed !== true)
		throw trackerItemError(`this ${item.confirm} ask needs a confirm step`, 409);
	const change = resolveAnswer(item, { ...body, answer: option.label }, context);
	return {
		...change,
		fields: { ...change.fields, answer_option: String(index + 1) },
		appendNote: `answered with option ${index + 1}: ${option.label}`
	};
}

function answerWithText(
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
): TrackerItemChange {
	if (!body.answer) throw trackerItemError('answer text required');
	const change = resolveAnswer(item, body, context);
	const screenshot = trackerReviewScreenshot(item, body);
	return { ...change, fields: { ...change.fields, ...clearedChoice(item), ...screenshot } };
}

function resolveAnswer(
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
): TrackerItemChange {
	const change = trackerResolveItem(item, body, context);
	const { by, answer_origin } = body;
	return by === 'Daniel via Hub' || by === 'QA automation via Hub'
		? { ...change, fields: { ...change.fields, answer_origin } }
		: change;
}

/** The steps of an item transition that deal with an ask's choices. */
export const trackerAskTransitions = {
	answer: trackerAnswerItem,
	choiceFields: trackerAskChoiceFields,
	cleared: clearedAsk
};
