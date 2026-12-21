// @harness-uid u_cnvsoutsd3
/** Raised when a requested canvas lies outside the currently open project root. */
export class CanvasOutsideProjectError extends Error {
	name = 'CanvasOutsideProjectError';
}
