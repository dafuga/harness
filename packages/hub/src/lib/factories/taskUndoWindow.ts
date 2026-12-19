export function taskUndoWindow() {
	const until = Date.now() + 5000;
	return {
		active: () => Date.now() < until,
		expire(callback: () => void) {
			const timer = setTimeout(callback, Math.max(0, until - Date.now()));
			return () => clearTimeout(timer);
		}
	};
}

export function taskUndoOffer(
	task: { id: string; title: string },
	taskVersion: string,
	undoOf: string
) {
	return { taskId: task.id, title: task.title, taskVersion, undoOf, window: taskUndoWindow() };
}
