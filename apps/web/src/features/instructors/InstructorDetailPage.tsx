import { MarkdownContent } from '../../components/MarkdownContent';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, ExternalLink, Github, Linkedin, Star, Users } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/ui/EmptyState';
import { QueryErrorState } from '../../components/QueryErrorState';
import { Seo } from '../../components/Seo';
import { Skeleton } from '../../components/ui/Skeleton';
import { instructorsApi } from '../../lib/instructorsApi';

export function InstructorDetailPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const instructorQuery = useQuery({
    queryKey: ['instructor', slug],
    queryFn: () => instructorsApi.getBySlug(slug),
    enabled: Boolean(slug),
  });
  const instructor = instructorQuery.data;
  const statsQuery = useQuery({
    queryKey: ['instructor-stats', instructor?.id],
    queryFn: () => instructorsApi.getStats(instructor!.id),
    enabled: Boolean(instructor?.id),
  });

  if (instructorQuery.isLoading) {
    return (
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-16 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton variant="rectangle" className="h-52 w-full" />
      </div>
    );
  }
  if (instructorQuery.isError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <QueryErrorState error={instructorQuery.error} onRetry={() => instructorQuery.refetch()} title="无法加载讲师信息" />
      </div>
    );
  }
  if (!instructor) return null;

  const courses = instructor.courseLinks.filter((link) => link.course.status === 'published');
  const stats = statsQuery.data;
  const socials = [
    { href: instructor.linkedinUrl, label: 'LinkedIn', icon: Linkedin },
    { href: instructor.githubUrl, label: 'GitHub', icon: Github },
    { href: instructor.websiteUrl, label: '个人网站', icon: ExternalLink },
  ].filter((item): item is { href: string; label: string; icon: typeof Linkedin } => Boolean(item.href));

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <Seo
        title={`${instructor.name} · 讲师`}
        description={instructor.headline ?? instructor.bio ?? `${instructor.name} 的讲师主页`}
        path={`/instructors/${instructor.slug}`}
      />
      <section className="og-band">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-14 lg:px-8">
          <Link to="/instructors" className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-900 transition-colors">
            <ArrowLeft className="h-4 w-4" /> 返回讲师列表
          </Link>
          <div className="mt-7 grid gap-7 md:grid-cols-[144px_1fr] md:items-start">
            <div className="flex h-32 w-32 md:h-36 md:w-36 items-center justify-center overflow-hidden rounded-full bg-brand-50 text-4xl font-bold text-brand-700 ring-1 ring-brand-100">
              {instructor.avatarUrl ? (
                <img src={instructor.avatarUrl} alt={`${instructor.name} 的头像`} className="h-full w-full object-cover" />
              ) : (
                instructor.name.charAt(0)
              )}
            </div>
            <div>
              <p className="inline-flex items-center rounded-full bg-brand-50 px-3 py-0.5 text-xs font-semibold text-brand-700">
                一线讲师
              </p>
              <h1 className="mt-2.5 text-3xl font-bold tracking-tight md:text-4xl text-neutral-900">{instructor.name}</h1>
              <p className="mt-1.5 text-base text-neutral-600">
                {[instructor.title, instructor.company].filter(Boolean).join(' · ')}
              </p>
              {instructor.headline && <p className="mt-4 max-w-3xl text-sm md:text-base leading-7 text-neutral-700">{instructor.headline}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {instructor.expertiseLinks.map(({ expertise }) => (
                  <span key={expertise.id} className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700">
                    {expertise.label}
                  </span>
                ))}
              </div>
              {socials.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2.5">
                  {socials.map(({ href, label, icon: Icon }) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-neutral-200/80 bg-neutral-0 px-4 py-2 text-xs font-medium text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50 hover:text-neutral-900 transition-colors"
                    >
                      <Icon className="h-3.5 w-3.5" /> {label}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 py-10 pb-16 sm:px-6 lg:px-8">
        {statsQuery.isError ? (
          <div className="rounded-2xl border border-warning-500/30 bg-warning-100 text-warning-700 px-4 py-3 text-sm font-medium">
            统计信息暂时无法加载, 请稍后再试。
          </div>
        ) : stats ? (
          <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Metric icon={BookOpen} label="课程" value={String(stats.courseCount)} />
            <Metric icon={Users} label="学习人次" value={stats.studentCount.toLocaleString()} />
            <Metric icon={Star} label="平均评分" value={stats.reviewCount ? stats.averageRating.toFixed(1) : '暂无'} />
            <Metric icon={Users} label="完成率" value={`${Math.round(stats.completionRate * 100)}%`} />
          </section>
        ) : null}

        {instructor.bio && (
          <section className="mt-10 rounded-2xl border border-neutral-200/80 bg-neutral-0 p-6 sm:p-8 shadow-sm max-w-3xl">
            <h2 className="text-lg font-bold text-neutral-900">讲师简介</h2>
            <MarkdownContent>{instructor.bio ?? ''}</MarkdownContent>
          </section>
        )}

        <section className="mt-10">
          <h2 className="text-xl font-bold text-neutral-900">相关课程</h2>
          {courses.length ? (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {courses.map(({ course, role }) => (
                <Link
                  key={`${course.id}-${role}`}
                  to={`/courses/${course.id}`}
                  className="group rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 shadow-sm transition-colors hover:border-neutral-300"
                >
                  <p className="inline-flex items-center rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
                    {role === 'mentor' ? '导师' : '主讲'} · {course.level}
                  </p>
                  <h3 className="mt-3 text-base font-bold text-neutral-900 group-hover:text-brand-700 transition-colors">
                    {course.title}
                  </h3>
                  <p className="mt-2.5 text-xs text-neutral-500">{course.duration}</p>
                </Link>
              ))}
            </div>
          ) : (
            <div className="mt-5">
              <EmptyState icon={<BookOpen className="h-5 w-5" />} title="暂无公开课程" description="讲师的公开课程上线后会展示在这里。" />
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function Metric({ icon: Icon, label, value }: { icon: typeof BookOpen; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 shadow-sm">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
        <Icon className="h-4 w-4" />
      </span>
      <div className="mt-4 text-2xl font-bold tabular-nums text-neutral-900">{value}</div>
      <div className="mt-1 text-xs text-neutral-500">{label}</div>
    </div>
  );
}
