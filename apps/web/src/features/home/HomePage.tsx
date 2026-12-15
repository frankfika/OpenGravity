import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ArrowUp, ArrowUpRight, Code2, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { Course, DiscoveryEntry } from '@secondplanet/shared-types';
import { Seo } from '../../components/Seo';
import api from '../../lib/api';
import { pickSite } from '../../lib/cms';
import { useAuthStore } from '../../stores/authStore';
import { useChatCapability } from '../../hooks/useChatCapability';
import { useWebAssistantStore } from '../../stores/webAssistantStore';
import { useMyActivity } from '../dashboard/useMyActivity';
import { nextAction } from '../dashboard/nextAction';
import { useRegistrationClock } from '../hackathons/useRegistrationClock';
import { ActivityList, HackathonPreview } from './ActivityList';
import { categories, eventFeed, expired, useDiscovery } from './discovery';
import './HomePage.css';

function Composer({ signedIn, projects }: { signedIn: boolean; projects: boolean }) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const chat = useChatCapability(signedIn);
  const canAsk = signedIn && !chat.isLoading && chat.enabled;
  const text = query.trim();
  function ask() {
    const assistant = useWebAssistantStore.getState();
    if (text) assistant.setDraftInput(text);
    assistant.openDrawer();
  }
  return (
    <>
      <form
        role="search"
        className="og-input"
        onSubmit={(e) => {
          e.preventDefault();
          if (text) navigate('/search?q=' + encodeURIComponent(text));
        }}
      >
        <Sparkles aria-hidden="true" />
        <input
          aria-label="搜索课程、项目和活动"
          value={query}
          maxLength={200}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索课程、项目和活动"
        />
        <button type="submit" disabled={!text} aria-label="搜索">
          <ArrowUp />
        </button>
      </form>
      <div className="og-hints">
        {canAsk && (
          <button type="button" onClick={ask}>
            问 AI 助手 <Sparkles size={14} />
          </button>
        )}
        {!canAsk && (
          <Link to="/search?q=AI">
            探索 AI 应用 <ArrowUpRight size={14} />
          </Link>
        )}
        <Link to="/hackathons">
          找一场黑客松 <ArrowUpRight size={14} />
        </Link>
        <Link to={projects ? '/discover/project' : '/courses'}>
          {projects ? '参与开源' : '浏览课程'} <ArrowUpRight size={14} />
        </Link>
      </div>
    </>
  );
}

function PersonalStart({ name }: { name: string }) {
  const { home, items, myHackathons } = useMyActivity();
  const now = useRegistrationClock();
  const action = nextAction(myHackathons.data ?? [], items, now);
  const loading = home.isPending || myHackathons.isPending;
  return (
    <div className="og-personal">
      <h1>
        {name || '你好'}，{action ? '接着上次继续' : '今天想做点什么？'}
      </h1>
      {action ? (
        <Link className="og-resume" to={action.href}>
          <span>
            <strong>{action.title}</strong>
            {'progress' in action ? (
              <small>已完成 {action.progress}%</small>
            ) : (
              action.pending && (
                <small>
                  提交截止{' '}
                  {new Date(action.deadline).toLocaleString('zh-CN', {
                    timeZone: 'Asia/Shanghai',
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  （北京时间）
                </small>
              )
            )}
          </span>
          <b>
            {action.label} <ArrowRight size={16} />
          </b>
        </Link>
      ) : loading ? (
        <span role="status">正在查看学习和报名进度…</span>
      ) : (
        <Link to="/dashboard">我的学习与报名 →</Link>
      )}
      {(home.isError || myHackathons.isError) && (
        <button
          type="button"
          onClick={() => {
            if (home.isError) void home.refetch();
            if (myHackathons.isError) void myHackathons.refetch();
          }}
        >
          部分进度加载失败，点击重试
        </button>
      )}
    </div>
  );
}

function Featured({ entries, loading }: { entries: DiscoveryEntry[]; loading: boolean }) {
  const now = useRegistrationClock();
  const project = entries.find((e) => e.kind === 'project' && !expired(e, now));
  const courses = useQuery({
    queryKey: ['home', 'courses'],
    queryFn: async () => (await api.get<Course[]>('/api/v1/courses?sort=popular')).data,
    enabled: !loading && !project,
    staleTime: 60_000,
    retry: 1,
  });
  const course = courses.data?.[0];
  if (loading || (!project && courses.isLoading)) return <p role="status">正在加载精选…</p>;
  if (!project && courses.isError)
    return <button onClick={() => void courses.refetch()}>课程加载失败，点击重试</button>;
  const href = project
    ? project.topic
      ? '/discover/project?topic=' + encodeURIComponent(project.topic)
      : project.href
    : course
      ? '/courses/' + course.id
      : '/hackathons';
  return (
    <Link className="og-project" to={href}>
      <span>
        <Code2 size={18} />
        {project ? categories.project : course ? '精选课程' : '探索实践'}
      </span>
      <h3>{project?.title || course?.title || '参加黑客松'}</h3>
      <p>
        {project?.summary ||
          (course
            ? [
                course.instructor,
                course.duration,
                course.costType === 'paid' ? '付费' : course.costType === 'charity' ? '公益' : '免费',
              ]
                .filter(Boolean)
                .join(' · ')
            : '从真实赛题中找到灵感')}
      </p>
      <b>
        {project ? '探索项目' : course ? '查看课程' : '浏览黑客松'} <ArrowUpRight size={16} />
      </b>
      <img src="/images/open-gravity.webp" width="760" height="620" alt="" />
    </Link>
  );
}

function hackathonsFirst(order: unknown) {
  if (typeof order === 'string') {
    try {
      order = JSON.parse(order);
    } catch {
      order = String(order).split(',');
    }
  }
  return Array.isArray(order) && order.find((k) => k === 'hackathons' || k === 'courses') === 'hackathons';
}

function Panel({ title, more, children }: { title: string; more?: string; children: ReactNode }) {
  return (
    <section>
      <div className="og-heading">
        <h2>{title}</h2>
        {more && (
          <Link to={more} aria-label={'全部' + title}>
            全部 <ArrowRight size={16} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export function HomePage() {
  const user = useAuthStore((s) => s.user);
  const { settings, entries } = useDiscovery();
  const headline = pickSite(settings.data, 'brand.hero.headline').trim();
  const title = !headline || /^与 AI 一起[,，]\s*构建未来$/.test(headline) ? '今天想做点什么？' : headline;
  const first = hackathonsFirst(settings.data?.['home.moduleOrder']);
  const feature = (
    <Panel title="本周精选">
      <Featured entries={entries} loading={settings.isPending} />
    </Panel>
  );
  const now = useRegistrationClock();
  const events = eventFeed(entries, now);
  const schedule = (
    <div className="space-y-8 min-w-0">
      <Panel title="黑客松" more="/hackathons">
        <HackathonPreview />
      </Panel>
      {events.length > 0 && (
        <Panel title="近期活动" more="/discover/event">
          <ActivityList feed={events.slice(0, 3)} now={now} />
        </Panel>
      )}
    </div>
  );
  return (
    <div className="og-home">
      <Seo
        title={title}
        description={pickSite(
          settings.data,
          'brand.hero.subheadline',
          'zh-CN',
          '发现 AI 课程、开源项目和黑客松，从想法开始创造。',
        )}
        path="/"
      />
      <section className="og-hero">
        <div className="og-sky" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        {user ? <PersonalStart name={user.name} /> : <h1 className="og-star">{title}</h1>}
        <Composer
          key={user?.id || 'guest'}
          signedIn={!!user}
          projects={entries.some((entry) => entry.kind === 'project' && !expired(entry, Date.now()))}
        />
      </section>
      <div className={'og-panels' + (first ? ' reverse' : '')}>
        {first ? schedule : feature}
        {first ? feature : schedule}
      </div>
    </div>
  );
}
