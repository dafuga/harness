// @harness-uid u_rewihhv273
import type { LinkedRead } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type { HomeOpenAsk } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { BrowserComputerService } from './BrowserComputerService';

export type Connect = (hostId: string) => BrowserComputerService;

/** What one computer answered: its data, or why there is none. */
export type ComputerAnswer<T> =
	| { kind: 'ready'; hostId: string; value: T }
	| { kind: 'update-app' | 'update-page' | 'tracker-unreadable' | 'no-answer' };

/** A connected computer and the questions it showed, which are the only ones it is sent. */
export interface AnsweringComputer {
	link: BrowserComputerService;
	asks: HomeOpenAsk[];
}

type ReadyAnswer<T> = Extract<ComputerAnswer<T>, { kind: 'ready' }>;

/** Every computer that answered, or the one reason there is no data. */
export type ComputerAnswers<T> =
	| { state: 'ready'; linked: number; answers: ReadyAnswer<T>[] }
	| Exclude<LinkedRead<T>, { state: 'ready' }>;
