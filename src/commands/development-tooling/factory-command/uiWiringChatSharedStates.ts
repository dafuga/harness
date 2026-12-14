// @harness-uid u_csb8x2k9p4
import type { BindingLike, NormalizablePlan, StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap.types';

export type ChatBlockName = 'ActionButton' | 'StatusPill' | 'SourceHeader' | 'QuotedMessage' | 'RecipientRows' | 'InlineNotice' | 'UndoBar' | 'ChatCardShell';
const NAMES: readonly ChatBlockName[] = ['ActionButton', 'StatusPill', 'SourceHeader', 'QuotedMessage', 'RecipientRows', 'InlineNotice', 'UndoBar', 'ChatCardShell'];
const compOf = (n: ChatBlockName) => `packages/reports/src/built/components/${n}.svelte`;

export function chatBlockName(target: string): ChatBlockName | null {
	const t = target.trim().toLowerCase();
	return NAMES.find((n) => n.toLowerCase() === t) ?? null;
}

const loc = (comp: string, kind: 'field' | 'action', selector: string, label: string, prop: string, step: string): BindingLike => ({
	kind, selector, label, component: comp, prop, factory: 'ui-local', step, port: prop, apiRequest: 'local only',
	module: `output/built-factories/ui-local/steps/${step}/${step}.ts`, moduleSha256: null, definitionSha256: null
});

export function chatBlockDefaultBindings(name: ChatBlockName): BindingLike[] {
	const c = compOf(name);
	if (name === 'ActionButton') return [
		loc(c, 'field', 'button.ab-btn', 'Button label', 'label', 'btn-label'),
		loc(c, 'field', 'button.ab-btn[data-variant]', 'Button variant (primary/secondary/destructive/link)', 'variant', 'btn-variant'),
		loc(c, 'field', 'button.ab-btn[data-busy]', 'Busy label while in flight', 'busyLabel', 'btn-busy'),
		loc(c, 'field', 'p.ab-reason', 'Disabled reason text', 'disabledReason', 'btn-reason'),
		loc(c, 'field', 'a.ab-btn--link', 'Optional external href (via linkSegments)', 'href', 'btn-href'),
		loc(c, 'field', 'button.ab-btn[aria-label]', 'Accessible name (required when label has no letters, e.g. "Back", "Close chat")', 'ariaLabel', 'btn-aria-label'),
		loc(c, 'action', 'button.ab-btn', 'Click handler', 'onClick', 'btn-click')
	];
	if (name === 'StatusPill') return [
		loc(c, 'field', 'span.sp-pill', 'Short status word', 'label', 'pill-label'),
		loc(c, 'field', 'span.sp-pill[data-tone]', 'Tone (neutral/info/success/warning/error/recommended)', 'tone', 'pill-tone')
	];
	if (name === 'SourceHeader') return [
		loc(c, 'field', 'div.sh-row', 'App name (Gmail, Slack, Telegram, or custom)', 'appName', 'source-app'),
		loc(c, 'field', 'div.sh-acct', 'Account identifier', 'account', 'source-account'),
		loc(c, 'field', 'span.sh-status', 'Status label passed to locked StatusPill', 'statusLabel', 'source-status'),
		loc(c, 'field', 'span.sh-status[data-tone]', 'Status tone passed to locked StatusPill', 'statusTone', 'source-tone'),
		loc(compOf('StatusPill'), 'field', 'span.sp-pill', 'Locked StatusPill label', 'label', 'pill-label'),
		loc(compOf('StatusPill'), 'field', 'span.sp-pill[data-tone]', 'Locked StatusPill tone', 'tone', 'pill-tone')
	];
	if (name === 'QuotedMessage') return [
		loc(c, 'field', 'span.qm-sender', 'Optional sender name', 'sender', 'quote-sender'),
		loc(c, 'field', 'p.qm-text', 'Quoted message text', 'text', 'quote-text'),
		loc(c, 'field', 'div.qm-box[data-truncated]', 'Truncated flag for Show more', 'truncated', 'quote-truncated'),
		loc(c, 'action', 'button.qm-more', 'Expand quoted message via ActionButton', 'onShowMore', 'quote-more'),
		loc(compOf('ActionButton'), 'field', 'button.ab-btn', 'Locked ActionButton label', 'label', 'btn-label'),
		loc(compOf('ActionButton'), 'action', 'button.ab-btn', 'Locked ActionButton click', 'onClick', 'btn-click')
	];
	if (name === 'RecipientRows') return [
		loc(c, 'field', 'div.rr-list', 'To/Cc/Bcc recipient lists', 'to', 'rec-to'),
		loc(c, 'field', 'div.rr-cc', 'Cc recipient list', 'cc', 'rec-cc'),
		loc(c, 'field', 'div.rr-bcc', 'Bcc recipient list', 'bcc', 'rec-bcc'),
		loc(c, 'field', 'span.rr-new', 'Highlighted new recipients not in original thread', 'newRecipients', 'rec-new'),
		loc(c, 'action', 'button.rr-more', 'Open full recipient list via ActionButton', 'onShowAll', 'rec-more'),
		loc(compOf('ActionButton'), 'field', 'button.ab-btn', 'Locked ActionButton label', 'label', 'btn-label'),
		loc(compOf('ActionButton'), 'action', 'button.ab-btn', 'Locked ActionButton click', 'onClick', 'btn-click')
	];
	if (name === 'InlineNotice') return [
		loc(c, 'field', 'div.in-notice', 'Notice message text', 'message', 'notice-msg'),
		loc(c, 'field', 'div.in-notice[data-tone]', 'Tone (error/warning/info/success)', 'tone', 'notice-tone'),
		loc(c, 'field', 'div.in-notice[aria-busy]', 'Loading/busy flag (sets aria-busy="true" when reading live data)', 'busy', 'notice-busy'),
		loc(c, 'field', 'div.in-actions', 'Zero, one, or two ActionButton definitions', 'actions', 'notice-actions'),
		loc(c, 'action', 'button.in-act', 'Invoke notice action via ActionButton', 'onAction', 'notice-action'),
		loc(compOf('ActionButton'), 'field', 'button.ab-btn', 'Locked ActionButton label', 'label', 'btn-label'),
		loc(compOf('ActionButton'), 'action', 'button.ab-btn', 'Locked ActionButton click', 'onClick', 'btn-click')
	];
	if (name === 'UndoBar') return [
		loc(c, 'field', 'div.ub-bar', 'Status text ("Discarding.")', 'message', 'undo-msg'),
		loc(c, 'field', 'div.ub-bar[data-state]', 'State (running or undone; clock owned by wrapper)', 'state', 'undo-state'),
		loc(c, 'action', 'button.ub-undo', 'Undo action via locked ActionButton', 'onUndo', 'undo-click'),
		loc(compOf('ActionButton'), 'field', 'button.ab-btn', 'Locked ActionButton label', 'label', 'btn-label'),
		loc(compOf('ActionButton'), 'action', 'button.ab-btn', 'Locked ActionButton click', 'onClick', 'btn-click')
	];
	return [
		loc(c, 'field', 'article.ccs-card', 'Card title', 'title', 'shell-title'),
		loc(c, 'field', 'p.ccs-sub', 'Card subtitle', 'subtitle', 'shell-sub'),
		loc(c, 'field', 'article.ccs-card[data-variant]', 'Variant (normal/highlighted/loading/failed; same min-height)', 'variant', 'shell-variant'),
		loc(c, 'field', 'div.ccs-body', 'Card body text or error', 'bodyText', 'shell-body')
	];
}

export function chatBlockSlotMap(name: ChatBlockName): ComponentSlotMap {
	const c = compOf(name);
	const sel: Record<ChatBlockName, [string, string]> = {
		ActionButton: ['button.ab-btn', 'label'],
		StatusPill: ['span.sp-pill', 'label'],
		SourceHeader: ['div.sh-row', 'appName'],
		QuotedMessage: ['div.qm-box', 'text'],
		RecipientRows: ['div.rr-list', 'to'],
		InlineNotice: ['div.in-notice', 'message'],
		UndoBar: ['div.ub-bar', 'message'],
		ChatCardShell: ['article.ccs-card', 'title']
	};
	const [containerSelector, source] = sel[name];
	return { component: c, containerSelector, slots: [{ selector: containerSelector, kind: 'body', label: `${name} shared chat building block`, source }] };
}

const fp = (name: ChatBlockName, props: Record<string, unknown>) => ({ [compOf(name)]: props });

export function chatBlockStates(name: ChatBlockName): StateLike[] {
	const na: StateLike[] = [
		{ name: 'loading', notApplicable: 'Busy/loading is covered by component variant states.' },
		{ name: 'empty', notApplicable: 'Empty handling is owned by the parent card.' },
		{ name: 'error', notApplicable: 'Error presentation is covered by InlineNotice and ChatCardShell.' },
		{ name: 'disabled', notApplicable: 'Disabled state is covered directly by ActionButton disabledReason.' },
		{ name: 'offline', notApplicable: 'Offline connectivity is owned by HubPagesShell.' },
		{ name: 'pending approval', notApplicable: 'Approval flows are owned by parent cards.' }
	];
	if (name === 'ActionButton') return [
		{ name: 'populated', when: 'Primary action button ready (44px high on phone)', shows: 'Gold primary button using HtmlButton', fixtureProps: fp(name, { label: 'Send', variant: 'primary', busyLabel: null, disabledReason: null, href: null, ariaLabel: null }) },
		{ name: 'secondary', when: 'Secondary button variant', shows: 'Quiet raised secondary button', fixtureProps: fp(name, { label: 'Edit', variant: 'secondary', busyLabel: null, disabledReason: null, href: null, ariaLabel: null }) },
		{ name: 'destructive', when: 'Destructive button variant', shows: 'Soft red destructive button', fixtureProps: fp(name, { label: 'Discard', variant: 'destructive', busyLabel: null, disabledReason: null, href: null, ariaLabel: null }) },
		{ name: 'busy', when: 'Action in flight with busyLabel', shows: 'Disabled button showing "Sending…"', fixtureProps: fp(name, { label: 'Send', variant: 'primary', busyLabel: 'Sending…', disabledReason: null, href: null, ariaLabel: null }) },
		{ name: 'disabledReason', when: 'Disabled with visible plain reason', shows: 'Disabled button plus reason "Connect Gmail on your Mac to send."', fixtureProps: fp(name, { label: 'Send', variant: 'primary', busyLabel: null, disabledReason: 'Connect Gmail on your Mac to send.', href: null, ariaLabel: null }) },
		{ name: 'linkForm', when: 'Optional external link form (Open in Gmail)', shows: 'Link opening in new tab via linkSegments', fixtureProps: fp(name, { label: 'Open in Gmail', variant: 'link', busyLabel: null, disabledReason: null, href: 'https://example.com/mail/1', ariaLabel: null }) },
		{ name: 'iconLabel', when: 'Symbol-only label ("×") with readable accessible name', shows: 'Secondary button displaying "×" with aria-label="Close chat"', fixtureProps: fp(name, { label: '×', variant: 'secondary', busyLabel: null, disabledReason: null, href: null, ariaLabel: 'Close chat' }) },
		...na
	];
	if (name === 'StatusPill') return [
		{ name: 'populated', when: 'Neutral status word built on explorer-kit Pill', shows: 'Compact neutral pill', fixtureProps: fp(name, { label: 'Draft', tone: 'neutral' }) },
		{ name: 'info', when: 'Info tone', shows: 'Blue info pill', fixtureProps: fp(name, { label: 'Queued', tone: 'info' }) },
		{ name: 'success', when: 'Success tone', shows: 'Green success pill', fixtureProps: fp(name, { label: 'Sent', tone: 'success' }) },
		{ name: 'warning', when: 'Warning tone', shows: 'Amber warning pill', fixtureProps: fp(name, { label: 'Updated', tone: 'warning' }) },
		{ name: 'error', when: 'Error tone', shows: 'Red error pill', fixtureProps: fp(name, { label: 'Failed', tone: 'error' }) },
		{ name: 'recommended', when: 'Recommended tone', shows: 'Gold recommended pill', fixtureProps: fp(name, { label: 'Recommended', tone: 'recommended' }) },
		...na.filter((s) => s.name !== 'error')
	];
	if (name === 'SourceHeader') return [
		{ name: 'populated', when: 'Gmail source with StatusPill on the right', shows: 'Gmail badge, sam@example.com, green Ready StatusPill', fixtureProps: fp(name, { appName: 'Gmail', account: 'sam@example.com', statusLabel: 'Ready', statusTone: 'success' }) },
		{ name: 'slackLongAccount', when: 'Slack with long workspace account name', shows: 'Slack badge, ellipsized long account, warning Updated StatusPill', fixtureProps: fp(name, { appName: 'Slack', account: 'example-very-long-workspace-name.slack.com', statusLabel: 'Updated', statusTone: 'warning' }) },
		{ name: 'telegram', when: 'Telegram channel', shows: 'Telegram badge, @sam_example, info Sending… StatusPill', fixtureProps: fp(name, { appName: 'Telegram', account: '@sam_example', statusLabel: 'Sending…', statusTone: 'info' }) },
		{ name: 'unknownApp', when: 'Unknown app uses first letter icon', shows: 'First-letter badge "C" for CustomApp with neutral Draft StatusPill', fixtureProps: fp(name, { appName: 'CustomApp', account: 'ops@example.com', statusLabel: 'Draft', statusTone: 'neutral' }) },
		...na
	];
	if (name === 'QuotedMessage') return [
		{ name: 'populated', when: 'Short quoted message with sender', shows: 'Sender name and quoted text', fixtureProps: fp(name, { sender: 'Alex Rivera', text: 'Can we move the DNS cutover to 09:00 Lisbon?', truncated: false }) },
		{ name: 'longTruncated', when: 'Long quoted text with Show more button', shows: 'Truncated text with Show more action', fixtureProps: fp(name, { sender: 'Alex Rivera', text: 'Here is the full rollout plan for all three regions including rollback checks and verification.', truncated: true }) },
		{ name: 'noSender', when: 'Kept text in DraftEditor with no sender', shows: 'Quoted box without sender line', fixtureProps: fp(name, { sender: null, text: 'Hi Alex, the updated launch window works on our side.', truncated: false }) },
		...na
	];
	if (name === 'RecipientRows') return [
		{ name: 'populated', when: 'To, Cc, and Bcc recipients all visible', shows: 'To, Cc, Bcc rows with zero hidden recipients', fixtureProps: fp(name, { to: ['alex@example.com'], cc: ['jordan@example.com'], bcc: ['ops-log@example.com'], newRecipients: [] }) },
		{ name: 'manyRecipients', when: 'More than 2 recipients collapsed with "and 4 more"', shows: 'Shows first recipients plus "and 4 more" action', fixtureProps: fp(name, { to: ['alex@example.com', 'jordan@example.com', 'sam@example.com', 'pat@example.com', 'lee@example.com', 'kim@example.com'], cc: [], bcc: [], newRecipients: [] }) },
		{ name: 'newRecipient', when: 'Added recipient not in original thread', shows: 'Highlights new-person@example.com in warning ink', fixtureProps: fp(name, { to: ['alex@example.com', 'new-person@example.com'], cc: [], bcc: [], newRecipients: ['new-person@example.com'] }) },
		{ name: 'none', when: 'No recipients set', shows: 'Plain notice "No recipient set"', fixtureProps: fp(name, { to: [], cc: [], bcc: [], newRecipients: [] }) },
		...na
	];
	if (name === 'InlineNotice') return [
		{ name: 'populated', when: 'Warning notice with 2 ActionButtons (built on Notice + ActionButton)', shows: 'Amber notice with Show latest and Keep my text buttons', fixtureProps: fp(name, { message: 'This draft was changed elsewhere.', tone: 'warning', busy: false, actions: [{ id: 'latest', label: 'Show latest', variant: 'secondary' }, { id: 'keep', label: 'Keep my text', variant: 'primary' }] }) },
		{ name: 'errorOneAction', when: 'Error notice with 1 ActionButton', shows: 'Red error notice with Retry send button', fixtureProps: fp(name, { message: 'The provider rejected this request. Nothing was sent.', tone: 'error', busy: false, actions: [{ id: 'retry', label: 'Retry send', variant: 'secondary' }] }) },
		{ name: 'infoNoAction', when: 'Info notice without actions', shows: 'Calm blue info notice', fixtureProps: fp(name, { message: 'Sample mode: nothing was sent.', tone: 'info', busy: false, actions: [] }) },
		{ name: 'successNoAction', when: 'Success notice without actions', shows: 'Green success notice', fixtureProps: fp(name, { message: 'Sent via Gmail.', tone: 'success', busy: false, actions: [] }) },
		{ name: 'loading', when: 'Reading live data from linked Mac (aria-busy="true", tone="info", actions=[])', shows: 'Calm blue info notice with aria-busy="true" and no action buttons', fixtureProps: fp(name, { message: 'Checking your Mac…', tone: 'info', busy: true, actions: [] }) },
		...na.filter((s) => s.name !== 'loading')
	];
	if (name === 'UndoBar') return [
		{ name: 'populated', when: 'Wrapper clock running during 6s discard window', shows: '"Discarding." with Undo ActionButton (zero timers inside)', fixtureProps: fp(name, { message: 'Discarding.', state: 'running' }) },
		{ name: 'undone', when: 'User tapped Undo', shows: '"Discard cancelled. Your draft is kept."', fixtureProps: fp(name, { message: 'Discard cancelled. Your draft is kept.', state: 'undone' }) },
		...na
	];
	return [
		{ name: 'populated', when: 'Normal card frame built on explorer-kit Card', shows: 'Title, subtitle, body, and button row', fixtureProps: fp(name, { title: '3 options · headphones under €300', subtitle: '3 stores · prices checked 14:02', variant: 'normal', bodyText: 'Nothing is bought without asking you.' }) },
		{ name: 'highlighted', when: 'Highlighted approval card frame', shows: 'Warm gold-tinted Card frame', fixtureProps: fp(name, { title: 'Approve this purchase?', subtitle: 'Nordlys Audio · €249.00', variant: 'highlighted', bodyText: 'Approve asks for Face ID on your iPhone.' }) },
		{ name: 'loadingShell', when: 'Loading state keeping finished card min-height', shows: 'Loading placeholder at full card height so chat does not jump', fixtureProps: fp(name, { title: '', subtitle: '', variant: 'loading', bodyText: 'Loading card…' }) },
		{ name: 'failedShell', when: 'Failed state keeping finished card min-height', shows: 'Error message at full card height so chat does not jump', fixtureProps: fp(name, { title: '', subtitle: '', variant: 'failed', bodyText: 'Could not load this card.' }) },
		...na
	];
}
