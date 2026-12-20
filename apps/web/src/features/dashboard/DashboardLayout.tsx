import { useBrandName } from '../../lib/brand';
import { Link, Outlet, useParams } from 'react-router-dom';
import { ArrowLeft, GraduationCap, PenLine } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { progressApi } from '../../lib/progressApi';
import { useAuthStore } from '../../stores/authStore';
import api from '../../lib/api';
import type { CreatePageState } from '../topics/CreatePage';

export function DashboardLayout() {
  const brand = useBrandName();
  const params = useParams<{ courseId?: string; lessonId?: string }>();
  const user = useAuthStore((s) => s.user);

  const { data: courseFromUrl, error: courseFromUrlError } = useQuery({
    queryKey: ['course', params.courseId],
    queryFn: async () => {
      if (!params.courseId) return null;
      const { data } = await api.get<{ id: string; title: string }>(`/api/v1/courses/${params.courseId}`);
      return data;
    },
    enabled: !!params.courseId,
    staleTime: 60_000,
    retry: 1,
  });
  useEffect(() => {
    if (courseFromUrlError) {
      // eslint-disable-next-line no-console
      console.warn('[DashboardLayout] courseFromUrl failed:', courseFromUrlError);
    }
  }, [courseFromUrlError]);

  const { data: courseProgress, error: courseProgressError } = useQuery({
    queryKey: ['progress', 'course', params.courseId, user?.id],
    queryFn: () => progressApi.getCourseProgress(params.courseId!),
    enabled: !!user && !!params.courseId,
    staleTime: 30_000,
    retry: 1,
  });
  useEffect(() => {
    if (courseProgressError) {
      // eslint-disable-next-line no-console
      console.warn('[DashboardLayout] courseProgress failed:', courseProgressError);
    }
  }, [courseProgressError]);

  const courseTitle = courseFromUrl?.title ?? null;
  const progressPercent = courseProgress?.percent ?? 0;

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans flex flex-col">
      <header className="sticky top-0 z-50 bg-neutral-0/95 backdrop-blur-md border-b border-neutral-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>学习中心</span>
            </Link>

            {courseTitle && (
              <div className="flex-1 min-w-0 max-w-md border-l border-neutral-200 pl-3">
                <div className="flex items-center gap-1.5 text-xs text-neutral-700 truncate font-medium">
                  <GraduationCap className="w-3.5 h-3.5 shrink-0 text-brand-700" />
                  <span className="truncate">{courseTitle}</span>
                </div>
                <div className="hidden sm:block mt-1 h-1 rounded-full bg-neutral-200 overflow-hidden">
                  <div
                    className="h-full bg-brand-500 transition-[width]"
                    style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {params.courseId && params.lessonId && (
            <Link
              to="/create"
              state={{
                createSource: { type: 'lesson', courseId: params.courseId, lessonId: params.lessonId },
              } satisfies CreatePageState}
              aria-label="为这个课时创作讲解"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-brand-700 transition-colors hover:text-brand-900"
            >
              <PenLine className="w-4 h-4" aria-hidden="true" />
              <span aria-hidden="true" className="hidden sm:inline">创作讲解</span>
              <span aria-hidden="true" className="sm:hidden">创作</span>
            </Link>
          )}

          <Link to="/" className="og-star text-sm font-bold tracking-tight hover:text-brand-700">{brand}</Link>
        </div>
      </header>

      <Suspense fallback={<DashboardFallback />}>
        <Outlet />
      </Suspense>
    </div>
  );
}

// Dashboard 内 React.lazy() 路由的 fallback — 三栏布局的中部主区
// 保持 fill 高度,避免回流抖动
function DashboardFallback() {
  return (
    <div
      role="status"
      aria-label="加载中"
      className="flex-1 flex items-center justify-center text-neutral-600"
    >
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-neutral-900 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm">加载中…</span>
      </div>
    </div>
  );
}
