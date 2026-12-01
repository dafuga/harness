import type { ViteDevServer } from 'vite';
import type { SsrStandIns } from './standIns.types';

/** The server one request is answered from, and the stand-in import faults it recorded. */
export interface RowServer {
	server: ViteDevServer;
	faults: string[];
}

export interface ServerRequest {
	op: 'load' | 'render';
	pkgDir: string;
	standIns?: SsrStandIns;
	/** The row field the module stand-ins come from, named in a fault; `ssr.modules` by default. */
	field?: string;
}
