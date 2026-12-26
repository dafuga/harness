// @harness-uid u_kw7hf3onif
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import type { BrowserProvider } from './uiWiringCapture';

export type SaveCtx = {
	root: string;
	cfg: FactoryRunConfig;
	run: FactoryRunContext;
	model?: string;
	getBrowser?: BrowserProvider;
};
