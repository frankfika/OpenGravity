import { beforeEach, describe, expect, it } from 'vitest';
import { useWebAssistantStore } from './webAssistantStore';
import { useAuthStore } from './authStore';
import { queryClient } from '../lib/queryClient';

describe('authStore.updateUser', () => {
  beforeEach(() => {
    useAuthStore.getState().clearAuth();
  });

  it('updates the current user without replacing the rest of the session profile', () => {
    useAuthStore.getState().setAuth({
      id: 'user-1',
      email: 'student@example.com',
      name: '原姓名',
      role: 'student',
    }, 'access-token');

    useAuthStore.getState().updateUser({ name: '新姓名' });

    expect(useAuthStore.getState().user).toEqual({
      id: 'user-1',
      email: 'student@example.com',
      name: '新姓名',
      role: 'student',
    });
  });

  it('is a no-op when there is no authenticated user', () => {
    useAuthStore.getState().updateUser({ name: '不会写入' });
    expect(useAuthStore.getState().user).toBeNull();
  });
});

describe('authStore account cache isolation', () => {
  const alice = { id: 'alice', name: 'Alice', email: 'alice@example.com', role: 'student' as const };
  const bob = { id: 'bob', name: 'Bob', email: 'bob@example.com', role: 'student' as const };
  const privateKey = ['hackathons', 'my-registrations'];

  beforeEach(() => useAuthStore.getState().clearAuth());

  it('keeps assistant drafts on refresh and clears them on identity change or logout', () => {
    const auth = useAuthStore.getState();
    auth.setAuth(alice, 'first-token');
    useWebAssistantStore.getState().setDraftInput('私有问题');
    auth.setAuth(alice, 'refreshed-token');
    expect(useWebAssistantStore.getState().draftInput).toBe('私有问题');
    auth.setAuth(bob, 'second-token');
    expect(useWebAssistantStore.getState().draftInput).toBe('');
    useWebAssistantStore.getState().setDraftInput('另一条问题');
    auth.clearAuth();
    expect(useWebAssistantStore.getState().draftInput).toBe('');
  });

  it('removes unscoped private data before another account becomes visible', () => {
    useAuthStore.getState().setAuth(alice, 'alice-token');
    queryClient.setQueryData(privateKey, [{ id: 'alice-registration' }]);
    let cacheAtIdentityChange: unknown = 'not-notified';
    const unsubscribe = useAuthStore.subscribe((state) => {
      if (state.user?.id === 'bob') cacheAtIdentityChange = queryClient.getQueryData(privateKey);
    });
    useAuthStore.getState().setAuth(bob, 'bob-token');
    unsubscribe();
    expect(cacheAtIdentityChange).toBeUndefined();
    expect(queryClient.getQueryData(privateKey)).toBeUndefined();
  });

  it('clears cached data on logout and prevents an old request from restoring it', async () => {
    useAuthStore.getState().setAuth(alice, 'alice-token');
    let resolveRequest!: (value: string[]) => void;
    const request = queryClient.fetchQuery({
      queryKey: privateKey,
      queryFn: () => new Promise<string[]>((resolve) => { resolveRequest = resolve; }),
    }).catch(() => undefined);
    useAuthStore.getState().clearAuth();
    resolveRequest(['alice-registration']);
    await request;
    expect(queryClient.getQueryData(privateKey)).toBeUndefined();
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('preserves cache during same-account token refresh and profile edits', () => {
    useAuthStore.getState().setAuth(alice, 'alice-token');
    queryClient.setQueryData(privateKey, ['alice-registration']);
    useAuthStore.getState().setAuth(alice, 'refreshed-token');
    useAuthStore.getState().updateUser({ name: 'Updated Alice' });
    expect(queryClient.getQueryData(privateKey)).toEqual(['alice-registration']);
  });

  it('clears cached privileged data when the role changes', () => {
    useAuthStore.getState().setAuth({ ...alice, role: 'admin' }, 'admin-token');
    queryClient.setQueryData(['admin-users'], ['private-admin-data']);
    useAuthStore.getState().updateUser({ role: 'student' });
    expect(queryClient.getQueryData(['admin-users'])).toBeUndefined();
  });
});
