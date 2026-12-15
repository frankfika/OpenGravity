import { useMyActivity } from './useMyActivity';
import { useAuthStore } from '../../stores/authStore';
import { ArrowRight, BookOpen, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, buttonClassName } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { CourseCoverArt } from '../home/WorkspaceCovers';
import { MyHackathonsSection } from './MyHackathonsSection';

export function MyLearningHomePage() {
  const { home, items, aiCoursesEnabled, myHackathons } = useMyActivity();
  const name = useAuthStore((s) => s.user?.name);

  return (
    <div className="min-h-[75vh] bg-neutral-50">
      <div className="og-band">
        <div className="mx-auto max-w-6xl px-5 flex flex-wrap gap-3 items-center justify-between">
          <div>
            <h1 className="og-title og-star break-words text-neutral-900">
              {name ? `${name}的学习与参赛` : '我的学习与参赛'}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-neutral-500">
              <a href="#courses" className="mr-5 inline-block py-2 hover:underline">
                课程 {items.length}
                {home.hasNextPage ? '+' : ''}
              </a>
              <a href="#registrations" className="inline-block py-2 hover:underline">
                黑客松 {myHackathons.data?.length}
              </a>
            </p>
          </div>
          <nav aria-label="个人中心" className="flex flex-wrap items-center gap-x-5 text-sm text-neutral-700">
            <Link className="py-3 hover:text-brand-700" to="/profile">
              个人资料
            </Link>
            <Link className="py-3 hover:text-brand-700" to="/dashboard/notifications">
              通知
            </Link>
            <Link className="py-3 hover:text-brand-700" to="/dashboard/orders">
              订单
            </Link>
            <Link className="py-3 hover:text-brand-700" to="/dashboard/certificates">
              证书
            </Link>
          </nav>
          {aiCoursesEnabled && items.length > 0 && (
            <Link to="/ai-courses/new" className={buttonClassName()}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>创建自己的课程</span>
            </Link>
          )}
        </div>
      </div>
      <div className="og-account-grid max-w-6xl mx-auto px-5 py-7">
        <div id="registrations" className="scroll-mt-24">
          <MyHackathonsSection
            registrations={myHackathons.data ?? []}
            isLoading={myHackathons.isPending}
            isError={myHackathons.isError}
            error={myHackathons.error}
            onRetry={() => void myHackathons.refetch()}
          />
        </div>

        <section
          id="courses"
          className={`scroll-mt-24 rounded-2xl border border-neutral-200 bg-neutral-0 ${items.length && !myHackathons.data?.length ? 'order-first' : ''}`}
        >
          <div className="flex items-center gap-2 border-b border-neutral-200 px-5 py-4">
            <BookOpen className="h-4 w-4 text-brand-700" aria-hidden="true" />
            <h2 className="text-base font-semibold">我的课程</h2>
            {items.length > 0 && (
              <Link to="/courses" className="ml-auto text-xs text-neutral-600 hover:text-brand-700">
                全部课程 →
              </Link>
            )}
          </div>
          <div className="p-4 sm:p-5">
            {home.isPending ? (
              <div className="grid gap-4">
                {Array.from({ length: 4 }).map((_, index) => (
                  <Skeleton key={index} className="h-36 rounded-2xl" />
                ))}
              </div>
            ) : home.isError ? (
              <section role="alert" className="rounded-2xl border border-neutral-200 bg-neutral-0 p-8">
                <h2 className="font-semibold text-neutral-900">学习记录暂时无法加载</h2>
                <Button variant="secondary" className="mt-4" onClick={() => void home.refetch()}>
                  重新加载
                </Button>
              </section>
            ) : items.length === 0 ? (
              <section className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 p-6 text-center sm:p-10">
                <BookOpen className="mx-auto h-8 w-8 text-neutral-400" aria-hidden="true" />
                <h2 className="mt-4 text-xl font-semibold text-neutral-900">还没有进行中的学习</h2>
                <p className="mt-2 text-sm text-neutral-600">
                  {aiCoursesEnabled
                    ? '选择平台课程，或者从一个问题开始创建你的第一门 AI 课程。'
                    : '选择一门平台课程开始学习。'}
                </p>
                <div className="mx-auto mt-6 flex max-w-xs flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
                  <Link to="/courses" className={buttonClassName({ variant: 'secondary', fullWidth: true })}>
                    浏览课程
                  </Link>
                  {aiCoursesEnabled && (
                    <Link to="/ai-courses/new" className={buttonClassName({ fullWidth: true })}>
                      问一个问题
                    </Link>
                  )}
                </div>
              </section>
            ) : (
              <>
                <div className="grid gap-4">
                  {items.map((item) => {
                    const progress = Math.min(100, Math.max(0, item.progress));
                    return (
                      <Link
                        key={`${item.kind}:${item.id}`}
                        to={item.continueHref}
                        className="group rounded-2xl border border-neutral-200/80 bg-neutral-0 p-4 sm:p-5 transition-colors motion-reduce:transition-none hover:border-neutral-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2"
                      >
                        <div className="flex items-start gap-3.5 sm:gap-4">
                          <div className="w-24 h-16 shrink-0 rounded-xl overflow-hidden">
                            <CourseCoverArt
                              variant="card"
                              title={item.title}
                              className="h-full w-full rounded-xl"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={
                                  item.kind === 'ai_personal'
                                    ? 'rounded-full bg-info-100 text-info-700 px-2.5 py-0.5 text-[11px] font-semibold'
                                    : 'rounded-full bg-neutral-100 text-neutral-700 px-2.5 py-0.5 text-[11px] font-semibold'
                                }
                              >
                                {item.kind === 'ai_personal' ? 'AI 自建课程' : '平台课程'}
                              </span>
                              <ArrowRight
                                className="h-4 w-4 text-neutral-400 transition-colors motion-reduce:transition-none group-hover:text-neutral-900"
                                aria-hidden="true"
                              />
                            </div>
                            <h2 className="mt-2 text-base sm:text-lg font-semibold tracking-tight text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-2">
                              {item.title}
                            </h2>
                          </div>
                        </div>
                        <div className="mt-4 flex items-center justify-between text-xs text-neutral-500">
                          <span>学习进度</span>
                          <span className="tabular-nums font-medium">{progress}%</span>
                        </div>
                        <div
                          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-100"
                          role="progressbar"
                          aria-label={`${item.title}学习进度`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={progress}
                        >
                          <div
                            className="h-full rounded-full bg-brand-500"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
                {home.hasNextPage && (
                  <div className="mt-8 flex justify-center">
                    <Button
                      variant="secondary"
                      isLoading={home.isFetchingNextPage}
                      onClick={() => void home.fetchNextPage()}
                    >
                      加载更多
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
