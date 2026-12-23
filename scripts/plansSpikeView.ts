// @harness-uid u_cqipr7acwr
import type { Intent } from '../packages/engine/src/index';
// Describe the roles, data and regions. Discovery supplies the component imports and contracts.
export const plans: Intent[] = [
	{
		role: 'app shell',
		props: {
			activePage: 'page',
			mockMode: 'mock',
			scope: 'scope',
			alerts: 'alerts',
			account: 'account',
			onNavigate: 'navigate',
			onScopeChange: 'changeScope',
			onOpenVault: 'vault'
		},
		slots: {
			children: [
				{
					role: 'plan card',
					when: 'plain',
					each: { from: 'cards', key: 'id', group: 'cards' },
					props: { card: 'card', open: 'open' }
				},
				{
					role: 'list group',
					when: 'review',
					each: { from: 'cards', key: 'id', group: 'cards' },
					props: { title: 'review' },
					slots: { children: [{ role: 'plan card', props: { card: 'card', open: 'open' } }] }
				},
				{
					role: 'page header',
					region: 'header',
					props: { title: 'title', summary: 'summary' },
					slots: {
						children: [
							{
								role: 'list row',
								when: 'editing',
								props: { title: 'filterTitle', buttons: 'filters', buttonTapped: 'preference' }
							}
						]
					}
				},
				{
					role: 'projects page skeleton',
					region: 'feedback',
					when: 'loading',
					props: { label: 'summary' }
				},
				{
					role: 'empty message',
					region: 'feedback',
					when: 'notice',
					props: {
						title: 'notice.title',
						text: 'notice.text',
						kind: 'notice.kind',
						retry: 'notice.retry'
					}
				}
			]
		}
	}
];
export const detail: Intent[] = [
	{
		role: 'modal',
		props: { title: 'title', isOpen: 'visible', variant: 'variant', onClose: 'close' },
		slots: {
			children: [
				{ role: 'empty message', when: 'description', props: { text: 'description' } },
				{
					role: 'list row',
					each: { from: 'steps', key: 'id' },
					props: { title: 'title', open: 'open' },
					slots: {
						meta: [
							{ role: 'status label', when: 'status', props: { label: 'status', state: 'status' } }
						]
					}
				}
			]
		}
	}
];
