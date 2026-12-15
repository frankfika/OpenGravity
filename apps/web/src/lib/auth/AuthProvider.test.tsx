/**
 * AuthGuard 权限跳转测试
 *
 * 关注:
 *   - 非管理员访问 /admin/* → 跳 /403 (而不是静默回首页 "/")
 *   - 管理员正常放行
 *   - 未登录 → 跳 /auth/login?from=...
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from './AuthContext';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { LocalAuthAdapter } from './LocalAuthAdapter';
import { queryClient } from '../queryClient';
import { AuthGuard, AuthProvider } from './AuthProvider';
import type { AuthUser } from '../../stores/authStore';

function authValue(user: AuthUser | null): AuthContextValue {
  return {
    user,
    identities: [],
    providers: [],
    signIn: async () => ({ user: user as AuthUser, accessToken: 'token' }),
    signOut: async () => undefined,
    updateUser: () => undefined,
    bindProvider: async () => undefined,
    unbindProvider: async () => undefined,
    isAuthenticating: false,
  };
}

const student: AuthUser = {
  id: 'u-1',
  email: 'student@example.com',
  name: '普通学员',
  role: 'student',
};

const admin: AuthUser = {
  id: 'u-2',
  email: 'admin@example.com',
  name: '管理员',
  role: 'admin',
};

function renderGuard(user: AuthUser | null, path = '/admin/settings') {
  return render(
    <AuthContext.Provider value={authValue(user)}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/settings" element={<AuthGuard requireAdmin><div>后台设置</div></AuthGuard>} />
          <Route path="/403" element={<div>403 无权限</div>} />
          <Route path="/auth/login" element={<div>登录页</div>} />
          <Route path="/" element={<div>首页</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('AuthGuard — 管理员权限', () => {
  it('非管理员访问后台时跳到 403 页面', async () => {
    renderGuard(student);

    expect(await screen.findByText('403 无权限')).toBeTruthy();
    expect(screen.queryByText('后台设置')).toBeNull();
    // 关键: 不再静默跳首页
    expect(screen.queryByText('首页')).toBeNull();
  });

  it('管理员正常看到后台内容', async () => {
    renderGuard(admin);

    expect(await screen.findByText('后台设置')).toBeTruthy();
    expect(screen.queryByText('403 无权限')).toBeNull();
  });

  it('未登录时跳登录页(带 from 参数)', async () => {
    renderGuard(null);

    expect(await screen.findByText('登录页')).toBeTruthy();
    expect(screen.queryByText('403 无权限')).toBeNull();
  });
});

describe('匿名启动与公开查询', () => {
  it.each(['会话先完成', '课程先完成'])('%s 时公开页面都能收到结果', async (order) => {
    let finishRefresh!: (value: null) => void;
    const refresh = new Promise<null>(resolve => { finishRefresh = resolve; });
    let finishCourse!: (value: string) => void;
    const course = new Promise<string>(resolve => { finishCourse = resolve; });
    const adapter = LocalAuthAdapter.prototype;
    vi.spyOn(adapter, 'refresh').mockReturnValue(refresh);
    vi.spyOn(adapter, 'listProviders').mockResolvedValue([]);
    const identities = vi.spyOn(adapter, 'listMyIdentities').mockResolvedValue([]);
    function PublicCourse() {
      const { data } = useQuery({ queryKey: ['public-course'], queryFn: () => course });
      return <h1>{data ?? '加载中'}</h1>;
    }
    try {
      render(<QueryClientProvider client={queryClient}><AuthProvider><PublicCourse /></AuthProvider></QueryClientProvider>);
      expect(screen.getByText('加载中')).toBeInTheDocument();
      if (order === '课程先完成') {
        finishCourse('公开课');
        await screen.findByText('公开课');
      }
      finishRefresh(null);
      await waitFor(() => expect(identities).toHaveBeenCalledWith(null));
      finishCourse('公开课');
      expect(await screen.findByText('公开课')).toBeInTheDocument();
      expect(queryClient.getQueryData(['public-course'])).toBe('公开课');
    } finally {
      vi.restoreAllMocks();
      queryClient.clear();
    }
  });
});
