export type Rect = { x: number; y: number; width: number; height: number };
/** One part's picture moved off its place: by how much its corner and its size change. */
export type Moved = { name: string; by: Partial<Rect> };
