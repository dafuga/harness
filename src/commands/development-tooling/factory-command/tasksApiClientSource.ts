// @harness-uid u_kw7hf3onif
export function tasksApiClientSource(): string {
	return `import type { BrowserApi } from '../../utils/browserApi';
import type * as TasksData from '../../lib/data/TasksData';

export type TaskListQuery = Parameters<typeof TasksData.listTasks>[2];
export type TaskList = Awaited<ReturnType<typeof TasksData.listTasks>>;
export type TaskDetail = Awaited<ReturnType<typeof TasksData.readTask>>;
export type TaskControlAction = Parameters<typeof TasksData.requestTaskControl>[3];
export type TaskControlReceipt = Awaited<ReturnType<typeof TasksData.requestTaskControl>>;
export type TaskChatReceipt = Awaited<ReturnType<typeof TasksData.openTaskChat>>;
function task(id: string) { return '/api/tasks/' + encodeURIComponent(id); }
export const readTasks = (api: BrowserApi, query: TaskListQuery = {}): Promise<TaskList> => api.get('/api/tasks', Object.fromEntries(Object.entries(query ?? {}).map(([key, value]) => [key, value == null ? undefined : String(value)])));
export const readTaskDetail = (api: BrowserApi, id: string): Promise<TaskDetail> => api.get(task(id));
export const controlTask = (api: BrowserApi, id: string, action: TaskControlAction, requestId: string): Promise<TaskControlReceipt> => api.send('POST', task(id) + '/control', { action, requestId });
export const openTaskChat = (api: BrowserApi, id: string, message: string, requestId: string): Promise<TaskChatReceipt> => api.send('POST', task(id) + '/chat', { message, requestId });`;
}
