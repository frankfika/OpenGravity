import { useContext } from 'react';
import { BrandContext } from '../../lib/brand';
import { ArrowRight, BookOpen, GraduationCap, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Seo } from '../../components/Seo';

const PRINCIPLES = [
  {
    icon: BookOpen,
    title: '以实践检验学习',
    description: '课程围绕真实任务组织，让知识最终落到可以展示和复用的作品。',
  },
  {
    icon: GraduationCap,
    title: '让能力可被验证',
    description: '通过课程进度、项目成果与证书，形成清晰、连续的成长记录。',
  },
  {
    icon: Users,
    title: '连接个人与组织',
    description: '同时服务学习者、讲师和企业团队，让 AI 能力建设更容易协作。',
  },
] as const;

export function AboutPage() {
  const brand = useContext(BrandContext);
  return (
    <div className="bg-neutral-50 text-neutral-900">
      <Seo
        title="关于我们"
        description="SecondPlanet 致力于让 AI 时代的能力可学习、可实践、可验证。"
        path="/about"
      />

      <section className="og-band">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
          <p className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 mb-5">
            关于 {brand}
          </p>
          <h1 className="max-w-4xl text-4xl md:text-5xl font-bold tracking-tight leading-[1.12] text-neutral-900">
            让 AI 时代的能力
            <br />
            可学习、可实践、可验证
          </h1>
          <p className="max-w-2xl mt-6 text-base md:text-lg leading-8 text-neutral-600">
            {brand} 连接学习者、开发者和开源社区。在这里，你可以从一门课程开始，
            参加黑客松，和导师、企业一起把想法做成作品。
          </p>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20">
        <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-neutral-900 mb-8">我们坚持的三件事</h2>
        <div className="grid md:grid-cols-3 gap-5">
          {PRINCIPLES.map(({ icon: Icon, title, description }) => (
            <article
              key={title}
              className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-6 shadow-sm"
            >
              <span className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Icon className="w-5 h-5" aria-hidden="true" />
              </span>
              <h3 className="text-lg font-bold text-neutral-900">{title}</h3>
              <p className="mt-2.5 text-sm leading-6 text-neutral-600">{description}</p>
            </article>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            to="/courses"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-700 text-ink-fg px-6 py-3 text-sm font-semibold hover:bg-brand-900 transition-colors shadow-sm"
          >
            浏览课程 <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            to="/enterprise"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-neutral-300 bg-neutral-0 text-neutral-900 px-6 py-3 text-sm font-semibold hover:bg-neutral-100 transition-colors"
          >
            企业合作
          </Link>
        </div>
      </section>
    </div>
  );
}
