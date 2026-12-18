'use client';

import * as React from 'react';

interface AppStore {
  state: { profileId: string };
  setProfile: (profileId: string) => void;
}

const StoreContext = React.createContext<AppStore | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [profileId, setProfileId] = React.useState('');
  const value = React.useMemo<AppStore>(
    () => ({ state: { profileId }, setProfile: setProfileId }),
    [profileId],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useAppStore(): AppStore {
  const context = React.useContext(StoreContext);
  if (!context) throw new Error('useAppStore must be used inside AppStoreProvider');
  return context;
}
