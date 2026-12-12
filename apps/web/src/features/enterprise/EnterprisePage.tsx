import { BrandContext } from '../../lib/brand';
import { useContext, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Seo } from '../../components/Seo';
import { useToast } from '../../components/auth/Toast';
import {
  Building2,
  ArrowUpRight,
  Check,
  Mail,
  Phone,
  User as UserIcon,
  Building,
  Target,
  Sparkles,
  Send,
  Zap,
  GraduationCap,
  Briefcase,
} from 'lucide-react';
import api from '../../lib/api';
import { useList, usePageSettings, useSiteSettings, useI18n, pickPage } from '../../lib/cms';
import { useCollapsibleHero } from '../../hooks/useCollapsibleHero';
import { cn } from '../../lib/cn';
import { useAuthStore } from '../../stores/authStore';

// CMS 表用 icon 字符串名（如 Target）表示图标，这里映射为组件。
const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Target,
  GraduationCap,
  Briefcase,
};

// 复用 site/stats 的 KPI,4 个 slot 都从真实数据映射, 避免假数字
interface SiteStats {
  activeLearners: number;
  totalCourses: number;
  totalProjects: number;
  totalDegrees: number;
  activeHackathonCount: number;
  currentTermLabel: string;
}

function formatStatNumber(n: number | undefined | null): string {
  if (n == null) return '—';
  if (n >= 10000) {
    const v = n / 10000;
    return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}万`;
  }
  if (n >= 1000) {
    return n.toLocaleString('en-US');
  }
  return n.toString();
}

interface InquiryForm {
  name: string;
  email: string;
  company: string;
  teamSize: string;
  phone: string;
  topic: string;
  description: string;
}

const initialForm: InquiryForm = {
  name: '',
  email: '',
  company: '',
  teamSize: '1-10',
  phone: '',
  topic: '',
  description: '',
};

export function buildInquiryPrefill(
  search: URLSearchParams,
  user?: { name?: string; email?: string } | null,
): InquiryForm {
  return {
    ...initialForm,
    name: user?.name?.slice(0, 50) ?? '',
    email: user?.email?.slice(0, 100) ?? '',
    topic: (search.get('topic') ?? '').slice(0, 200),
    description: (search.get('description') ?? '').slice(0, 2000),
  };
}

export function EnterprisePage() {
  const brand = useContext(BrandContext);
  const [searchParams] = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const [form, setForm] = useState<InquiryForm>(() => buildInquiryPrefill(searchParams, user));
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { showToast } = useToast();

  // 公开站点统计(后端 GET /api/v1/site/stats 已就绪)
  const { data: stats } = useQuery({
    queryKey: ['site', 'stats'],
    queryFn: async () => {
      const { data } = await api.get<SiteStats>('/api/v1/site/stats');
      return data;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // CMS-driven copy
  const { t } = useI18n();
  const { data: entPages } = usePageSettings('enterprise', [
    'hero.eyebrow', 'hero.headline', 'hero.sub', 'hero.cta_primary', 'hero.cta_secondary',
    'inquiry.eyebrow', 'inquiry.headline', 'inquiry.sub', 'inquiry.eyebrow.form',
    'method.eyebrow', 'method.headline',
    'cases.eyebrow', 'cases.headline', 'cases.tag', 'cases.eyebrow_us',
    'stat.active_learners', 'stat.total_courses', 'stat.total_projects', 'stat.total_degrees',
    'form.name', 'form.email', 'form.company', 'form.phone',
    'form.team_size', 'form.team_sizes', 'form.topic', 'form.description',
    'form.placeholder.topic', 'form.placeholder.description',
  ]);
  const { data: industriesData } = useList<{
    id: string; key: string; label: string; description?: string | null;
    methodology?: { num: string; icon: string; title: string; desc: string; bullets: string[] }[];
    isActive?: boolean; orderIndex: number;
  }>('industries');
  const { data: methodsData } = useList<{
    id: string; num: string; icon?: string; title: string; desc: string; bullets: string[];
    isActive?: boolean; orderIndex: number;
  }>('enterprise-methods');
  const { data: siteData } = useSiteSettings(['brand.company.addresses']);

  // 行业与方法论只来自后台 CMS 表；空表就显示空状态，不回退旧业务数据。
  const industries = (industriesData ?? [])
    .filter((i) => i.isActive !== false)
    .map((i) => ({ id: i.id, label: i.label, desc: i.description ?? '' }));

  // 把 3 步法拉成 list — icon 字段是字符串名,ICON_MAP 映射到 lucide-react component
  const methods = (methodsData ?? [])
    .filter((m) => m.isActive !== false)
    .map((m) => ({
      id: m.id,
      num: m.num,
      icon: ICON_MAP[m.icon as string] ?? Target,
      title: m.title,
      desc: m.desc,
      bullets: m.bullets ?? [],
    }));

  // 团队规模来自 page_settings.enterprise.form.team_sizes。
  const teamSizeSetting = entPages?.['form.team_sizes'];
  const teamSizes = Array.isArray(teamSizeSetting?.items)
    ? teamSizeSetting.items.filter((item: unknown): item is string => typeof item === 'string')
    : [];

  // Hero copy
  const heroEyebrow = pickPage(entPages, 'hero.eyebrow', 'zh-CN', t('enterprise.eyebrow.hero', '企业培训'));
  const heroHeadline = pickPage(entPages, 'hero.headline', 'zh-CN', t('enterprise.headline.hero', 'Build\nYour\nAI Team.'));
  const heroSub = pickPage(entPages, 'hero.sub', 'zh-CN', t('enterprise.sub.hero', '1v1 咨询 + 定制化课程路径。从战略对齐到实战交付,我们与你的团队并肩作战,把 AI 真正变成生产力。'));
  const heroCtaPrimary = pickPage(entPages, 'hero.cta_primary', 'zh-CN', t('enterprise.cta.primary', 'Book 1v1 Consultation'));
  const heroCtaSecondary = pickPage(entPages, 'hero.cta_secondary', 'zh-CN', t('enterprise.cta.secondary', 'View Cases'));
  const heroLines = heroHeadline.replace('SecondPlanet', brand).split('\n');
  // 向下滚 → 收起顶部 hero, 向上滚 → 展开 (iOS Safari / Twitter 风格)
  const { ref: heroRef, isCollapsed } = useCollapsibleHero<HTMLElement>({ threshold: 120 });
  // Method copy
  const methodEyebrow = pickPage(entPages, 'method.eyebrow', 'zh-CN', t('enterprise.eyebrow.method', '合作流程'));
  const methodHeadline = pickPage(entPages, 'method.headline', 'zh-CN', t('enterprise.headline.method', 'How We\nWork'));
  const methodLines = methodHeadline.split('\n');
  // Cases copy
  const casesEyebrow = pickPage(entPages, 'cases.eyebrow', 'zh-CN', t('enterprise.eyebrow.cases', '服务行业'));
  const casesHeadline = pickPage(entPages, 'cases.headline', 'zh-CN', t('enterprise.headline.cases', 'Trusted By'));
  const casesTag = pickPage(entPages, 'cases.tag', 'zh-CN', t('enterprise.cases.tag', '示例 · 行业范围'));
  const casesEyebrowUs = pickPage(entPages, 'cases.eyebrow_us', 'zh-CN', t('enterprise.cases.eyebrow_us', 'Industries We Serve'));
  // Inquiry copy
  const inquiryEyebrowFull = pickPage(entPages, 'inquiry.eyebrow', 'zh-CN', t('enterprise.eyebrow.inquiry', '联系我们'));
  const inquiryHeadline = pickPage(entPages, 'inquiry.headline', 'zh-CN', t('enterprise.headline.inquiry', 'Start\nThe\nConversation'));
  const inquiryHeadlineLines = inquiryHeadline.split('\n');
  const inquirySub = pickPage(entPages, 'inquiry.sub', 'zh-CN', t('enterprise.inquiry.sub', '填写右侧表单,我们的解决方案顾问会在 1 个工作日内联系你,提供 1v1 定制咨询。'));
  // Address line — 没配 site_settings 时为空数组,不显示假地址
  const addressCities = (siteData?.['brand.company.addresses'] && Array.isArray(siteData['brand.company.addresses'])
    ? siteData['brand.company.addresses']
    : []) as string[];

  // 联系信息走 env 注入,没设时不显示该行(避免硬编码邮箱/电话)
  const enterpriseEmail =
    import.meta.env.VITE_PUBLIC_ENTERPRISE_EMAIL?.trim() ?? '';
  const enterprisePhone = import.meta.env.VITE_PUBLIC_ENTERPRISE_PHONE?.trim();

  // Stats 标签 (CMS 优先,i18n 兜底,空字符串兜底)
  const statActiveLearners = pickPage(entPages, 'stat.active_learners', 'zh-CN', t('company.stat.active_learners', ''));
  const statTotalCourses = pickPage(entPages, 'stat.total_courses', 'zh-CN', t('company.stat.total_courses', ''));
  const statTotalProjects = pickPage(entPages, 'stat.total_projects', 'zh-CN', t('company.stat.total_projects', ''));
  const statTotalDegrees = pickPage(entPages, 'stat.total_degrees', 'zh-CN', t('company.stat.total_degrees', ''));

  // 表单 label (CMS 优先,i18n 兜底,空字符串兜底)
  const labelName = pickPage(entPages, 'form.name', 'zh-CN', t('company.contact.field.name', ''));
  const labelEmail = pickPage(entPages, 'form.email', 'zh-CN', t('company.contact.field.email', ''));
  const labelCompany = pickPage(entPages, 'form.company', 'zh-CN', t('company.contact.field.company', ''));
  const labelPhone = pickPage(entPages, 'form.phone', 'zh-CN', t('company.contact.field.phone', ''));
  const labelTeamSize = pickPage(entPages, 'form.team_size', 'zh-CN', t('company.contact.field.team_size', ''));
  const labelTopic = pickPage(entPages, 'form.topic', 'zh-CN', t('company.contact.field.topic', ''));
  const labelDescription = pickPage(entPages, 'form.description', 'zh-CN', t('company.contact.field.description', ''));

  // 表单 placeholder
  const placeholderTopic = pickPage(entPages, 'form.placeholder.topic', 'zh-CN', t('company.contact.topic.placeholder', ''));
  const placeholderDescription = pickPage(entPages, 'form.placeholder.description', 'zh-CN', t('company.contact.form.desc', ''));

  // 表单 section eyebrow — 由 CMS 配
  const formEyebrow = pickPage(entPages, 'inquiry.eyebrow.form', 'zh-CN', t('company.contact.form.eyebrow', '在线咨询'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // 中文行内校验(报告 Round6: 空提交/非法邮箱原本直接打后端)
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim()) nextErrors.name = '请填写联系人姓名';
    if (!form.email.trim()) nextErrors.email = '请填写工作邮箱';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) nextErrors.email = '请输入有效邮箱';
    if (!form.company.trim()) nextErrors.company = '请填写公司名称';
    if (!form.topic.trim()) nextErrors.topic = '请填写咨询主题';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSubmitting(true);
    try {
      await api.post('/api/v1/enterprise/inquiries', form);
      setSuccess(true);
      setForm(initialForm);
      setErrors({});
      showToast(t('company.contact.success', '已收到您的咨询,我们会尽快联系您'), 'success', 4000);
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? t('company.contact.error', '提交失败，请稍后再试');
      // P0 (audit 2026-07-24): 改用 showToast 跟全项目一致, 弃 inline 红条
      showToast(msg, 'error', 4000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-neutral-50 text-neutral-900">
      <Seo
        title={heroHeadline.replace(/\n/g, ' ')}
        description={heroSub}
        path="/enterprise"
      />
      {/* ==================== HERO (WARM LIGHT-EDITORIAL) ==================== */}
      {/* 向下滚 → 收起, 向上滚 → 展开 (iOS Safari / Twitter 风格) */}
      <section
        ref={heroRef}
        className={cn(
          'og-band text-neutral-900 overflow-hidden transition-[max-height,opacity] duration-300 ease-out',
          isCollapsed ? 'max-h-0 opacity-0' : 'max-h-[1200px] opacity-100',
        )}
        aria-hidden={isCollapsed}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 mb-5">
            <Building2 className="w-3.5 h-3.5" /> {heroEyebrow}
          </div>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] text-neutral-900 mb-6">
            {heroLines[0] ?? heroHeadline}
            {heroLines[1] ? (
              <>
                <br />
                {heroLines[1]}
              </>
            ) : null}
            {heroLines[2] ? (
              <>
                <br />
                <span className="text-brand-700">{heroLines[2]}</span>
              </>
            ) : null}
          </h1>
          <p className="text-neutral-600 text-base md:text-lg leading-relaxed max-w-2xl mb-9">
            {heroSub}
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <a
              href="#inquiry"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-700 text-ink-fg px-6 py-3.5 font-semibold text-sm hover:bg-brand-900 transition-colors shadow-sm"
            >
              <span>{heroCtaPrimary}</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
            <a
              href="#cases"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-neutral-300 bg-neutral-0 text-neutral-900 px-6 py-3.5 font-semibold text-sm hover:bg-neutral-100 transition-colors"
            >
              <span>{heroCtaSecondary}</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
          </div>
        </div>
      </section>

      {/* ==================== STATS BAR (来自 GET /api/v1/site/stats) ==================== */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 md:pt-14">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { num: formatStatNumber(stats?.activeLearners), label: statActiveLearners },
            { num: formatStatNumber(stats?.totalCourses), label: statTotalCourses },
            { num: formatStatNumber(stats?.totalProjects), label: statTotalProjects },
            { num: formatStatNumber(stats?.totalDegrees), label: statTotalDegrees },
          ].map((s, i) => (
            <div
              key={i}
              className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-6 shadow-sm"
            >
              <div className="text-3xl md:text-4xl font-bold tracking-tight text-neutral-900 tabular-nums mb-1.5">
                {s.num}
              </div>
              <div className="text-xs font-medium text-neutral-500">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ==================== METHODOLOGY (3-STEP) ==================== */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20">
        <div className="text-xs font-semibold text-brand-700 mb-2">
          {methodEyebrow}
        </div>
        <h2 className="text-3xl md:text-4xl font-bold tracking-tight leading-tight text-neutral-900 mb-8">
          {methodLines[0] ?? methodHeadline}
          {methodLines[1] ? (
            <>
              <br />
              {methodLines[1]}
            </>
          ) : null}
        </h2>

        <div className="space-y-4">
          {methods.map(({ id, num, icon: Icon, title, desc, bullets }) => (
            <div
              key={id}
              className="grid grid-cols-1 md:grid-cols-12 rounded-2xl border border-neutral-200/80 bg-neutral-0 shadow-sm overflow-hidden hover:border-neutral-300 transition-colors"
            >
              <div className="md:col-span-3 p-6 md:p-7 border-b md:border-b-0 md:border-r border-neutral-200/70 bg-neutral-50/60 flex flex-col gap-4 justify-between">
                <span className="text-xs font-medium text-neutral-500">
                  Step
                </span>
                <div className="flex items-end justify-between gap-2">
                  <span className="text-5xl font-bold tracking-tight leading-none text-brand-700 tabular-nums">
                    {num}
                  </span>
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon className="w-5 h-5" />
                  </span>
                </div>
              </div>
              <div className="md:col-span-5 p-6 md:p-7 border-b md:border-b-0 md:border-r border-neutral-200/70">
                <h3 className="text-xl font-bold tracking-tight text-neutral-900 mb-2.5">{title}</h3>
                <p className="text-sm text-neutral-600 leading-relaxed">{desc}</p>
              </div>
              <div className="md:col-span-4 p-6 md:p-7 flex flex-col gap-2.5 justify-center">
                {bullets.map((b, bulletIndex) => (
                  <div
                    key={`${bulletIndex}-${b}`}
                    className="flex items-center gap-2 text-xs font-medium text-neutral-700"
                  >
                    <Check className="w-4 h-4 shrink-0 text-brand-700" /> {b}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ==================== CASES (BENTO) ==================== */}
      <section id="cases" className="border-t border-neutral-200/80 bg-neutral-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20">
          <div className="flex items-end justify-between flex-wrap gap-4 mb-10">
            <div>
              <div className="text-xs font-semibold text-brand-700 mb-2">
                {casesEyebrow}
              </div>
              <h2 className="text-3xl md:text-4xl font-bold tracking-tight leading-tight text-neutral-900">
                {casesHeadline}
              </h2>
            </div>
            <div className="flex flex-col sm:items-end gap-1.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-50 text-xs font-semibold text-brand-700">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-500" />
                {casesTag}
              </span>
              <div className="text-xs text-neutral-500">
                {casesEyebrowUs}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            {industries.map(({ id, label, desc }) => (
              <div
                key={id}
                className="rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-6 hover:bg-neutral-0 hover:border-neutral-300 hover:shadow-sm transition-colors"
              >
                <div className="text-base font-bold tracking-tight leading-snug text-neutral-900 mb-2">
                  {label}
                </div>
                <div className="text-xs text-neutral-600 leading-relaxed">{desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== INQUIRY FORM (LIGHT-EDITORIAL CARD) ==================== */}
      <section id="inquiry" className="border-t border-neutral-200/80 bg-neutral-50 py-14 md:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-neutral-200/80 bg-neutral-0 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            {/* Left: pitch */}
            <div className="lg:col-span-5 p-8 md:p-12 bg-brand-50/50 border-b lg:border-b-0 lg:border-r border-neutral-200/80 flex flex-col justify-center">
              <div className="inline-flex items-center gap-2 rounded-full bg-neutral-0 border border-brand-100 px-3 py-1 mb-6 w-fit">
                <span className="w-2 h-2 rounded-full bg-brand-500" />
                <span className="text-xs font-semibold text-brand-700">
                  {inquiryEyebrowFull}
                </span>
              </div>
              <h2 className="break-words [overflow-wrap:anywhere] text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-neutral-900 mb-4">
                {inquiryHeadlineLines[0] ?? inquiryHeadline}
                {inquiryHeadlineLines[1] ? (
                  <>
                    <br />
                    {inquiryHeadlineLines[1]}
                  </>
                ) : null}
                {inquiryHeadlineLines[2] ? (
                  <>
                    <br />
                    {inquiryHeadlineLines[2]}
                  </>
                ) : null}
              </h2>
              <p className="text-neutral-600 text-sm md:text-base leading-relaxed mb-8 max-w-md">
                {inquirySub}
              </p>

              <div className="space-y-3.5 border-t border-neutral-200/80 pt-6">
                {enterpriseEmail ? (
                  <div className="flex items-center gap-3 text-sm font-medium text-neutral-700">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-neutral-0 border border-neutral-200/80 text-brand-700">
                      <Mail className="w-4 h-4" />
                    </span>
                    <a
                      href={`mailto:${enterpriseEmail}`}
                      className="hover:text-brand-700 transition-colors underline underline-offset-4"
                    >
                      {enterpriseEmail}
                    </a>
                  </div>
                ) : null}
                {enterprisePhone ? (
                  <div className="flex items-center gap-3 text-sm font-medium text-neutral-700">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-neutral-0 border border-neutral-200/80 text-brand-700">
                      <Phone className="w-4 h-4" />
                    </span>
                    <span>{enterprisePhone}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 text-sm text-neutral-500">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-neutral-0 border border-neutral-200/80 text-neutral-400">
                      <Phone className="w-4 h-4" />
                    </span>
                    <span>{t('company.address.placeholder', '电话可通过邮件联系获取')}</span>
                  </div>
                )}
                {addressCities.length > 0 ? (
                  <div className="flex items-center gap-3 text-sm font-medium text-neutral-700">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-neutral-0 border border-neutral-200/80 text-brand-700">
                      <Building2 className="w-4 h-4" />
                    </span>
                    <span>{brand} · {addressCities.join(' · ')}</span>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Right: form */}
            <div className="lg:col-span-7 p-8 md:p-12 bg-neutral-0 text-neutral-900">
              {success ? (
                <div className="flex flex-col items-center justify-center h-full py-8 text-center">
                  <div className="w-16 h-16 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center mb-6">
                    <Check className="w-8 h-8" strokeWidth={2.5} />
                  </div>
                  <h3 className="text-2xl font-bold tracking-tight mb-3 break-words">{t('company.contact.success.title', '收到!')}</h3>
                  <p className="text-neutral-600 text-sm mb-8 max-w-md leading-relaxed">
                    {t('company.contact.success.desc', '我们的解决方案顾问会在 1 个工作日内通过邮件或电话联系你。')}
                  </p>
                  <button
                    onClick={() => setSuccess(false)}
                    className="inline-flex items-center justify-center rounded-full border border-neutral-300 px-5 py-2.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-100 transition-colors"
                  >
                    {t('company.contact.success.again', '再次提交 →')}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  <div>
                    <div className="text-xs font-semibold text-brand-700 mb-1.5">
                      {formEyebrow}
                    </div>
                    <h3 className="text-2xl font-bold tracking-tight break-words text-neutral-900">
                      {t('company.contact.form.title', '告诉我们你的需求')}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field
                      label={labelName}
                      icon={UserIcon}
                      value={form.name}
                      onChange={(v) => { setForm({ ...form, name: v }); setErrors((er) => ({ ...er, name: '' })); }}
                      required
                      error={errors.name}
                    />
                    <Field
                      label={labelEmail}
                      icon={Mail}
                      type="email"
                      value={form.email}
                      onChange={(v) => { setForm({ ...form, email: v }); setErrors((er) => ({ ...er, email: '' })); }}
                      required
                      error={errors.email}
                    />
                    <Field
                      label={labelCompany}
                      icon={Building}
                      value={form.company}
                      onChange={(v) => { setForm({ ...form, company: v }); setErrors((er) => ({ ...er, company: '' })); }}
                      required
                      error={errors.company}
                    />
                    <Field
                      label={labelPhone}
                      icon={Phone}
                      value={form.phone}
                      onChange={(v) => setForm({ ...form, phone: v })}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-neutral-700 mb-2 block">
                      {labelTeamSize}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {teamSizes.map((size, i) => (
                        <button
                          key={`${i}-${size}`}
                          type="button"
                          onClick={() => setForm({ ...form, teamSize: size })}
                          className={cn(
                            'px-4 py-2 rounded-full text-xs font-semibold transition-colors',
                            form.teamSize === size
                              ? 'bg-neutral-900 text-neutral-0'
                              : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 hover:text-neutral-900',
                          )}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  <Field
                    label={labelTopic}
                    icon={Zap}
                    value={form.topic}
                    onChange={(v) => { setForm({ ...form, topic: v }); setErrors((er) => ({ ...er, topic: '' })); }}
                    placeholder={placeholderTopic}
                    required
                    error={errors.topic}
                  />

                  <div>
                    <label className="text-xs font-medium text-neutral-700 mb-2 block">
                      {labelDescription}
                    </label>
                    <textarea
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      rows={4}
                      placeholder={placeholderDescription}
                      className="w-full px-4 py-3 rounded-xl bg-neutral-0 border border-neutral-200/80 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-colors resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-brand-700 text-ink-fg px-6 py-3.5 font-semibold text-sm hover:bg-brand-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                  >
                    <span>{submitting ? t('company.contact.submitting', '提交中...') : t('company.contact.submit', '提交咨询')}</span>
                    <Send className="w-4 h-4" />
                  </button>

                  <div className="text-xs text-neutral-500 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-brand-700" /> {t('company.contact.prefill.supported', 'AI Pre-fill supported in admin')}
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Field({
  label,
  icon: Icon,
  value,
  onChange,
  type = 'text',
  placeholder,
  required,
  error,
}: {
  label: string;
  icon: React.ElementType;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  error?: string;
}) {
  return (
    <div>
      <label className="text-xs font-medium text-neutral-700 mb-2 flex items-center gap-1.5">
        <Icon className="w-3.5 h-3.5 text-neutral-500" /> {label}
        {required && <span className="text-danger-700">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        aria-invalid={!!error}
        className="w-full px-4 py-3 rounded-xl bg-neutral-0 border border-neutral-200/80 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-colors aria-[invalid=true]:border-danger-700"
      />
      {error && <p role="alert" className="mt-1.5 text-xs text-danger-700">{error}</p>}
    </div>
  );
}
