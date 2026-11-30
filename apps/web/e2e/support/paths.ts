import { fileURLToPath } from 'node:url';

export const USER_STATE = fileURLToPath(new URL('../.auth/user.json', import.meta.url));
export const ADMIN_STATE = fileURLToPath(new URL('../.auth/admin.json', import.meta.url));
export const SIGNED_OUT = { cookies: [], origins: [] };
