// @harness-uid u_rewihhv273
import type {
	HomeTasksPage,
	LinkedRead
} from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type { RemoteMethod } from '../../../../remote/src/index';
import type { BrowserComputerService } from './BrowserComputerService';

export type Connect = (hostId: string) => BrowserComputerService;

/** One operation: its wire method, how its answer is checked, and any field besides the version. */
export interface LinkedRequest<T> {
	method: RemoteMethod;
	parse: (value: unknown) => T | null;
	fields?: { itemId: string } | HomeTasksPage;
}

/** What one computer answered: its data, or why there is none. */
export type ComputerAnswer<T> =
	| { kind: 'ready'; hostId: string; value: T; link: BrowserComputerService }
	| { kind: 'update-app' | 'update-page' | 'tracker-unreadable' | 'no-answer' };

type ReadyAnswer<T> = Extract<ComputerAnswer<T>, { kind: 'ready' }>;

/** Every computer that answered, or the one reason there is no data. */
export type ComputerAnswers<T> =
	| { state: 'ready'; linked: number; answers: ReadyAnswer<T>[] }
	| Exclude<LinkedRead<T>, { state: 'ready' }>;
