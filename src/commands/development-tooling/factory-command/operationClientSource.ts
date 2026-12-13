// @harness-uid u_kw7hf3onif
import { dirname, relative, resolve, sep } from 'node:path';
import type { OperationSpec } from './operationDataSource';

function relativeImport(fromFile: string, target: string): string {
	const path = relative(dirname(fromFile), target).split(sep).join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

export function operationClientSource(root: string, spec: OperationSpec): string {
	const from = resolve(root, spec.clientPath);
	const browserApi = relativeImport(from, resolve(root, 'packages/hub/src/utils/browserApi'));
	const dataModule = relativeImport(from, resolve(root, spec.dataPath)).replace(/\.ts$/, '');
	const ns = `${spec.domain}Data`;
	return `import type { BrowserApi } from '${browserApi}';
import type * as ${ns} from '${dataModule}';

export type ${spec.factory}Query = Parameters<typeof ${ns}.${spec.dataExport}>[2];
export type ${spec.factory}Result = Awaited<ReturnType<typeof ${ns}.${spec.dataExport}>>;
export const ${spec.clientExport} = (api: BrowserApi, query: ${spec.factory}Query = {}): Promise<${spec.factory}Result> => api.get('/api/${spec.apiPath}', ${spec.factory === 'ReadScheduled' ? '{cursor: query.cursor, limit: query.limit === undefined ? undefined : String(query.limit), source: query.source}' : 'Object.fromEntries(Object.entries(query ?? {}).map(([key, value]) => [key, value == null ? undefined : String(value)]))'});`;
}
