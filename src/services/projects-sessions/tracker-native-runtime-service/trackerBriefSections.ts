// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';

/** The primary Mac, the only computer that runs the automation Chrome. */
export const automationChromeNode = 'daniel-primary-mbp';

const remoteWork =
	/\b(?:grok-box|the box|dcnuc3|nuc|mb2|harbor-mbp-2|daniel-primary-mbp|primary mac|another computer|other computer|remote(?:ly)?|ssh|colima|host-work)\b/i;
const appWork =
	/\b(?:app|apps|feature|features|ui|screen|screens|page|pages|iphone|ios|android|mac app|hub|plan|planning|mock[ -]?mode|paid api|llm|voice|sms|payments?|stripe|twilio)\b/i;
const videoWork = /\b(?:video|videos|recording|screen[ -]?record\w*|screencast|walkthrough)\b/i;

/** Title, task and notes: the text a launch brief decides its optional sections from. */
function taskText(item: TrackerItem) {
	return [item.title, item.notes, ...(item.notes_log ?? []).map(({ text }) => text)]
		.filter(Boolean)
		.join('\n');
}

/** Which optional launch-brief sections apply to this item on this computer. */
export function trackerBriefSections(item: TrackerItem, node?: string) {
	const text = taskText(item);
	return {
		automationChrome: node === automationChromeNode,
		remoteWork: remoteWork.test(text),
		mockMode: appWork.test(text),
		video: videoWork.test(text)
	};
}
