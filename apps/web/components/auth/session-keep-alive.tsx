'use client';

import * as React from 'react';
import { authApi } from '@/lib/api/auth';

export function SessionKeepAlive() {
  React.useEffect(() => {
    authApi.currentUser().catch(() => undefined);
  }, []);
  return null;
}
