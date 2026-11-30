import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { test as setup } from '@playwright/test';
import {
  enrollTwoFactor,
  promoteToPlatformAdmin,
  registerVerified,
  signIn,
  uniqueEmail,
} from './support/accounts';
import { ADMIN_STATE, USER_STATE } from './support/paths';

setup('create a signed in user', async ({ request, baseURL }) => {
  const origin = baseURL ?? '';
  const email = uniqueEmail('user');
  await registerVerified(request, origin, email, 'E2E User');
  await signIn(request, origin, email);
  mkdirSync(dirname(USER_STATE), { recursive: true });
  await request.storageState({ path: USER_STATE });
});

setup('create a platform admin with two-factor', async ({ request, baseURL }) => {
  const origin = baseURL ?? '';
  const email = uniqueEmail('admin');
  await registerVerified(request, origin, email, 'E2E Admin');
  await promoteToPlatformAdmin(email);
  await signIn(request, origin, email);
  await enrollTwoFactor(request, origin);
  mkdirSync(dirname(ADMIN_STATE), { recursive: true });
  await request.storageState({ path: ADMIN_STATE });
});
