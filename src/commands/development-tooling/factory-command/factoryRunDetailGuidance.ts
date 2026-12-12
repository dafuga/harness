import { z } from 'zod';
import type { PropTarget } from './factoryRunPropDeclarations.types';

const root = 'packages/hub/src/';
const part = root + 'components/projects-sessions/';
const page = root + 'built/pages/';
const details = [
	{
		sha: '4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97',
		paths: [part + 'VaultView.svelte', part + 'VaultRequests.svelte', part + 'VaultChief.svelte'],
		text: 'In VaultView and VaultRequests use a native <button type="button" disabled> for each request. Use reviewLabel in VaultView and Review in VaultRequests followed by a right-arrow SVG. Never use a span as the control. Keep it disabled because native handoff is absent. No approval, callbacks, forms or routes. Keep the full grid below the controls in VaultView.'
	},
	{
		sha: '750ee6571e1538e2bcb6163b9fc566e21eae1ea9a2b055ad0ef0592d9b559bd8',
		paths: [
			page + 'HubNeedsYouAnswerPage.svelte',
			part + 'NeedsYouPrompt.svelte',
			part + 'NeedsYouChoice.svelte'
		],
		text: 'In page and prompt, use a left arrow and Needs you button with data-back above the project, question and summary. In page and choice target, show all supplied choices as whole native buttons type=button data-choice-id={row.id} disabled={!row.available} with title and description, gold Recommended badge for recommended only. Three equal left-aligned columns down to tablet, one column on phone. Other opens separately through the parent.'
	},
	{
		sha: '86822544045c51d1cf0843b99603be9fc310775d8c30f3e154f20c3eaf2e5448',
		paths: [page + 'HubTaskDetailPage.svelte', part + 'TaskDetailStatus.svelte'],
		text: 'Use a left arrow and Tasks button with data-back above the project, title and status. Render one complete status card on page and the same standalone status card for TaskDetailStatus. No CardFrame. Left aligned, max-width 760px. End with a full width gold button type=button data-task-id={id} disabled={!chatAvailable}, chat bubble SVG and Open chat.'
	}
];
export function detailGuidance(design: unknown, targets: PropTarget[]) {
	const parsed = z.object({ planSha256: z.string() }).safeParse(design);
	if (!parsed.success) return '';
	const spec = details.find((d) => d.sha === parsed.data.planSha256);
	if (
		targets.length !== spec?.paths.length ||
		!spec.paths.every((path) => targets.some((t) => t.path === path))
	)
		return '';
	if (spec.paths.includes(part + 'VaultRequests.svelte')) return spec.text;
	return (
		spec.text +
		' These buttons are markup for parent delegation. No handlers, forms or routes. For the checkerboard mark draw five inline SVG squares. Never print icon keys. No outer padding, the host supplies it.'
	);
}
