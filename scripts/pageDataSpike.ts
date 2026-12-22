import { pageData } from '../packages/engine/src/index';
export { pageData };
import type { View, Origin } from '../packages/engine/src/index';
import { plansCollection } from '../packages/hub/src/lib/projects-sessions/hubPlansCollection';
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
				actionTitle: ui,
				preference: action,
				actionTone: ui,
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
				'cards[].isMap': read('hasMap'),
				'cards[].isSteps': read('hasMap'),
				'cards[].title': read('title'),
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
					'ticketProgress'
				),
				'cards[].project': read('project'),
				'cards[].owner': read('model', 'state'),
				'cards[].status': read('state'),
				'cards[].review': read('reviewCount'),
				'cards[].eye': ui,
				'cards[].warn': ui,
				'cards[].progress': read('stepProgress'),
				'cards[].percent': read('stepProgress'),
				'cards[].caption': ui,
				'cards[].detail': read(
					'hasMap',
					'screenshotCount',
					'prototypeReady',
					'hasTimeline',
					'commentCount'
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
