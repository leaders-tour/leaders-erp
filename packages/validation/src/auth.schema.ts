import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4).max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenArgSchema = z.object({
  refreshToken: z.string().min(1).max(500).optional().nullable(),
});

export type RefreshTokenArgInput = z.infer<typeof refreshTokenArgSchema>;
