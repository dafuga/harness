import { viewFiles, type PageIO } from '../../../../engine/src/lib/development-tooling/pageActions';
import type { BrowserApi } from '../../utils/browserApi';

const files = import.meta.glob<unknown>('../../../../../designs/page-views/*.json', {
	eager: true,
	import: 'default'
});
export const views = viewFiles(
	Object.fromEntries(
		Object.entries(files).map(([file, plan]) => [file.split('/').at(-1)!.slice(0, -5), plan])
	)
);
export function pageIO(api: BrowserApi): PageIO {
	return (query, body) => {
		const endpoint = '/api/hub-home?' + new URLSearchParams(query);
		return body === undefined ? api.get(endpoint) : api.send('POST', endpoint, body);
	};
}
