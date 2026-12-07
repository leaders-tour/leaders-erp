import { ApolloProvider } from '@apollo/client';
import { useEffect, useMemo, useRef, type PropsWithChildren } from 'react';
import { AuthProvider, useAuth } from '../features/auth/context';
import { createApolloClient } from '../lib/apollo';

function ApolloAppProvider({ children }: PropsWithChildren): JSX.Element {
  const { employee, ensureAccessToken, getAccessToken } = useAuth();
  const sessionKey = employee?.id ?? null;
  const client = useMemo(
    () =>
      createApolloClient({
        ensureAccessToken,
        getAccessToken,
      }),
    [ensureAccessToken, getAccessToken, sessionKey],
  );
  const previousClientRef = useRef<typeof client | null>(null);

  useEffect(() => {
    const previousClient = previousClientRef.current;
    // Only clear the retired session. Clearing the current client here cancels
    // queries started by screens that mounted during sign-in.
    if (previousClient && previousClient !== client) {
      void previousClient.clearStore();
    }
    previousClientRef.current = client;
  }, [client]);

  return <ApolloProvider client={client}>{children}</ApolloProvider>;
}

export function AppProviders({ children }: PropsWithChildren): JSX.Element {
  return (
    <AuthProvider>
      <ApolloAppProvider>{children}</ApolloAppProvider>
    </AuthProvider>
  );
}
