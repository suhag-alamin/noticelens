'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { WORKSPACE_COOKIE } from './current';

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
const workspaceIdSchema = z.uuid();

export async function selectWorkspace(workspaceId: string): Promise<void> {
  const parsed = workspaceIdSchema.safeParse(workspaceId);
  if (!parsed.success) return;
  (await cookies()).set(WORKSPACE_COOKIE, parsed.data, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: ONE_YEAR_SECONDS,
  });
  revalidatePath('/app', 'layout');
}
