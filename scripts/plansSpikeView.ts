import type { Intent } from '../packages/engine/src/index.ts';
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
					when: 'isMap',
					each: { from: 'cards', key: 'id', group: 'cards' },
					props: { card: 'card', open: 'open' }
				},
				{
					role: 'item card',
					when: 'isSteps',
					each: { from: 'cards', key: 'id', group: 'cards' },
					props: { title: 'title', onOpen: 'open' },
					slots: {
						head: [
							{ role: 'status label', props: { label: 'project' } },
							{ role: 'status label', props: { label: 'owner', state: 'status' } },
							{
								role: 'status label',
								when: 'review',
								props: { label: 'review', tone: 'warn', icon: 'eye' }
							}
						],
						labels: [
							{
								role: 'meter',
								props: { display: 'progress', value: 'percent', label: 'caption', note: 'detail' }
							}
						]
					}
				},
				{
					role: 'page header',
					region: 'header',
					props: { title: 'title', summary: 'summary' },
					slots: {
						children: [
							{
								role: 'status label',
								when: 'editing',
								props: { label: 'actionTitle', tone: 'actionTone', onOpen: 'preference' }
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
