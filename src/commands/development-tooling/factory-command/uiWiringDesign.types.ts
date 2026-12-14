import { z } from 'zod';

export const designViewportSchema = z.strictObject({
	viewport: z.enum(['desktop', 'tablet', 'phone']),
	html: z.string().min(1).max(200_000),
	css: z.string().max(200_000)
});

export type UiWiringDesignViewport = z.infer<typeof designViewportSchema>;
