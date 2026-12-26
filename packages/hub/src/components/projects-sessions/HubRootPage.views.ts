import { resources } from '../../../../../designs/database.json';
import definitions from '../../../../../designs/page-views.json';
import {
	viewsWithResources,
	type PageIO
} from '../../../../engine/src/lib/development-tooling/pageActions';
import type { BrowserApi } from '../../utils/browserApi';

export const views = viewsWithResources(resources).parse(definitions);
export function pageIO(api: BrowserApi): PageIO {
	return (query, body) => {
		const endpoint = '/api/hub-home?' + new URLSearchParams(query);
		return body === undefined ? api.get(endpoint) : api.send('POST', endpoint, body);
	};
}
