import { useAuthStore } from '../../stores/authStore';
import { useRegistrationClock } from './useRegistrationClock';
import { isHackathonRegistrationOpen } from './registrationAvailability';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePublicHackathons } from '../home/discovery';
import { ArrowRight } from 'lucide-react';
import type { HackathonStatus } from '@secondplanet/shared-types';
import { Seo } from '../../components/Seo';
import { HackathonPosterTicket } from './HackathonPosterTicket';
import { useI18n } from '../../lib/cms';
import { Tabs } from '../../components/ui/Tabs';
import { SearchInput } from '../../components/ui/SearchInput';
import { QueryErrorState } from '../../components/QueryErrorState';

type SimpleFilter = 'all' | 'open' | 'past';

const SIMPLE_TABS: { key: SimpleFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'open', label: '正在报名' },
  { key: 'past', label: '往期赛事' },
];

const STATUS_PRIORITY: Record<HackathonStatus, number> = {
  active: 0,
  upcoming: 1,
  judging: 2,
  finished: 3,
  cancelled: 4,
};

export function HackathonListPage() {
  const signedIn = useAuthStore(s => !!s.user);
  const now = useRegistrationClock();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const activeTab = SIMPLE_TABS.find(tab => tab.key === params.get('tab'))?.key ?? 'all';
  const updateList = (query: string, tab: SimpleFilter, page = 1) => {
    const next = new URLSearchParams(params);
    next.delete('q');
    next.delete('tab');
    next.delete('page');
    if (query) next.set('q', query);
    if (tab !== 'all') next.set('tab', tab);
    if (page > 1) next.set('page', String(page));
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const { t } = useI18n();

  const { data: hackathons, isLoading, isError, error, refetch } = usePublicHackathons(search.trim());

  const filteredHackathons = useMemo(() => {
    const list = (hackathons ?? []).filter((h) => {
      if (h.status === 'cancelled') return false;
      if (activeTab === 'all') return true;
      if (activeTab === 'open') return isHackathonRegistrationOpen(h);
      return h.status === 'judging' || h.status === 'finished';
    });
    return [...list].sort(
      (a, b) => (STATUS_PRIORITY[a.status] ?? 9) - (STATUS_PRIORITY[b.status] ?? 9),
    );
  }, [activeTab, hackathons, now]);

  const openCount = useMemo(
    () => (hackathons ?? []).filter(isHackathonRegistrationOpen).length,
    [hackathons, now],
  );

  const pageSize = 24;
  const totalPages = Math.max(1, Math.ceil(filteredHackathons.length / pageSize));
  const currentPage = Math.min(totalPages, Math.max(1, Math.trunc(Number(params.get('page'))) || 1));
  const pageItems = filteredHackathons.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="bg-neutral-50 text-neutral-900 min-h-screen">
      <Seo
        title="黑客松"
        description="浏览 AI 黑客松赛事，查看报名时间与要求，参与项目实践。"
        path="/hackathons"
      />

      <section className="og-band">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="og-title og-star">黑客松</h1>
              <p className="mt-1 text-sm text-neutral-500">
                {openCount > 0 ? openCount + ' 场正在开放报名' : '发现赛题，组队做出你的作品'}
              </p>
            </div>
            <div className="w-full sm:max-w-xs">
              <SearchInput value={search} onChange={e => updateList(e.target.value, activeTab)} fullWidth
                placeholder={t('common.search.placeholder.hackathon', '搜索黑客松...')}
                ariaLabel={t('common.search.placeholder.hackathon', '搜索黑客松...')} />
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <Tabs<SimpleFilter>
            value={activeTab}
            onChange={tab => updateList(search, tab)}
            ariaLabel="黑客松筛选"
            items={SIMPLE_TABS}
            className="flex items-center gap-2"
            itemClassName={(_, active) =>
              `px-3.5 py-2 rounded-full whitespace-nowrap text-sm font-semibold transition-colors ${
                active
                  ? 'bg-neutral-900 text-neutral-0'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900'
              }`
            }
          />

            {signedIn && <Link to="/dashboard#registrations" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">我的报名 <ArrowRight size={15} /></Link>}
          </div>
        </div>
      </section>

      <section className="pt-8 pb-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          {isError ? (
            <QueryErrorState error={error} onRetry={refetch} />
          ) : isLoading ? (
            <div className="py-24 text-center text-neutral-600 text-sm">{t('common.loading', '加载中...')}</div>
          ) : pageItems.length ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {pageItems.map((h) => (
                  <HackathonPosterTicket key={h.id} hackathon={h} />
                ))}
              </div>
              {totalPages > 1 && (
                <div className="mt-8 pt-5 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200">
                  <div className="text-sm text-neutral-600">
                    第 <span className="font-medium text-neutral-900">{currentPage}</span> /{' '}
                    {totalPages} 页
                    <span className="ml-2">· 共 {filteredHackathons.length} 条</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateList(search, activeTab, currentPage - 1)}
                      disabled={currentPage <= 1}
                      className="px-3.5 py-1.5 rounded-md text-sm font-medium bg-neutral-0 border border-neutral-300 text-neutral-900 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      上一页
                    </button>
                    <button
                      type="button"
                      onClick={() => updateList(search, activeTab, currentPage + 1)}
                      disabled={currentPage >= totalPages}
                      className="px-3.5 py-1.5 rounded-md text-sm font-medium bg-neutral-0 border border-neutral-300 text-neutral-900 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-20 text-center">
              <p className="text-lg font-semibold text-neutral-900">没有找到符合条件的黑客松</p>
              <button
                type="button"
                onClick={() => {
                  updateList('', 'all');
                }}
                className="inline-flex items-center gap-1.5 mt-4 text-sm font-medium text-brand-900 hover:underline"
              >
                清除筛选 <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
