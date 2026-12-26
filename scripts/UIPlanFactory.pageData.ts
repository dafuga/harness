// @harness-uid u_afal552rsk
import { pageData } from '../packages/engine/src/index';
export { pageData };
import type { View, Origin } from '../packages/engine/src/index';
import { plansCollection } from '../packages/hub/src/components/projects-sessions/HubPlansCollection.model';
export const schema = plansCollection.preview;

const local = (local: string): Origin => ({ local });
const read = (...fields: string[]): Origin => ({ fields });
const action = local('Local interaction');
const ui = local('Presentation');
const status = local('Store state');
const sample = local('Mock shell data');
export function plansData(page: View[], panel: View[]) {
	return pageData(plansCollection.spec.query.operation, null, schema, [
		{
			name: 'Plans',
			view: page,
			bindings: {
				editing: ui,
				filterTitle: ui,
				filters: ui,
				preference: action,

				page: ui,
				title: ui,
				mock: ui,
				scope: sample,
				alerts: sample,
				account: sample,
				navigate: action,
				changeScope: action,
				vault: action,
				summary: read('id', 'state'),
				loading: status,
				notice: status,
				'notice.title': status,
				'notice.text': status,
				'notice.kind': status,
				'notice.retry': action,
				cards: read('id'),
				'cards[].id': read('id'),
				'cards[].open': action,
				'cards[].plain': read('reviewCount'),
				'cards[].review': read('reviewCount'),
				'cards[].card': read(
					'id',
					'project',
					'title',
					'state',
					'model',
					'hasMap',
					'screenshotCount',
					'commentCount',
					'prototypeReady',
					'stepProgress',
					'ticketProgress'
				)
			}
		},
		{
			name: 'Detail',
			view: panel,
			bindings: {
				title: read('title'),
				visible: ui,
				variant: ui,
				close: action,
				description: read('description'),
				steps: read('steps'),
				'steps[].id': read('steps'),
				'steps[].title': read('steps'),
				'steps[].status': read('steps'),
				'steps[].open': action
			}
		}
	]);
}
