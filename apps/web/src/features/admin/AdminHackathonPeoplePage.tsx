/** 活动报名、邀请统计与参赛作品管理。 */
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, FileText, ListChecks, UserPlus } from 'lucide-react';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { Tabs, TabPanel } from '../../components/ui/Tabs';
import { QueryErrorState } from '../../components/QueryErrorState';
import { AdminPageHeader } from './components/AdminForm';
import { RegistrationsPanel } from './hackathons/RegistrationsPanel';
import { InvitationRecords } from './hackathons/InvitationRecords';
import { InvitationLinksPanel } from './hackathons/InvitationLinksPanel';
import { SubmissionsPanel } from './hackathons/SubmissionsPanel';

const PEOPLE_TABS = [
  { key: 'registrations', label: '报名人员', icon: ListChecks },
  { key: 'invitations', label: '邀请统计', icon: UserPlus },
  { key: 'submissions', label: '参赛作品', icon: FileText },
] as const;
type PeopleTab = (typeof PEOPLE_TABS)[number]['key'];

export function AdminHackathonPeoplePage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  // 页签由 URL query 决定: ?tab=registrations(默认) / ?tab=invitations
  const requestedTab = searchParams.get('tab');
  const tab: PeopleTab = requestedTab === 'invitations' || requestedTab === 'submissions' ? requestedTab : 'registrations';

  const {
    data: hackathon,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['hackathon', id, 'admin'],
    queryFn: () => hackathonsApi.getById(id as string, { includeUnpublished: true }),
    enabled: !!id,
  });

  const hackathonTitle = hackathon?.title ?? '';


  function handleTabChange(next: string) {
    setSearchParams(next === 'registrations' ? {} : { tab: next }, { replace: true });
  }

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · Hackathons"
        title={hackathonTitle ? `活动管理 · ${hackathonTitle}` : '活动管理'}

        actions={
          <div className="flex flex-wrap items-center gap-3">
          <Link to="/admin/hackathons" className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 hover:underline"><ArrowLeft className="w-3.5 h-3.5" />返回活动列表</Link>
          <Link
            to={`/admin/hackathons/${id}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            编辑活动配置
          </Link>
          </div>
        }
      />

      {!isLoading && !isError && (
        <div className="sticky top-16 z-10 mb-5 bg-neutral-0 pt-2">
          <Tabs
            value={tab}
            onChange={handleTabChange}
            ariaLabel="活动数据"
            idPrefix="admin-hackathon-people"
            items={PEOPLE_TABS.map((item) => ({ ...item }))}
            className="flex gap-1 overflow-x-auto border-b border-neutral-200/80"
            itemClassName={(_, active) =>
              `shrink-0 px-3.5 py-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors ${
                active ? 'border-brand-700 text-brand-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'
              }`
            }
          />
        </div>
      )}

      {isError ? (
        <QueryErrorState error={error} onRetry={refetch} title="加载黑客松信息失败" />
      ) : isLoading ? (
        <div role="status" className="py-12 text-center text-sm text-neutral-600">正在加载活动数据…</div>
      ) : (
        <>
          <TabPanel value={tab} tabKey="registrations" idPrefix="admin-hackathon-people">
            {id && <RegistrationsPanel key={id} hackathonId={id} title={hackathonTitle} />}
          </TabPanel>

          <TabPanel value={tab} tabKey="invitations" idPrefix="admin-hackathon-people">
            <div className="space-y-8">
              {id ? <InvitationRecords key={id} hackathonId={id} /> : null}
              {id ? <InvitationLinksPanel key={`links-${id}`} hackathonId={id} /> : null}
            </div>
          </TabPanel>
          <TabPanel value={tab} tabKey="submissions" idPrefix="admin-hackathon-people">
            {id ? <SubmissionsPanel hackathonId={id} /> : null}
          </TabPanel>
        </>
      )}
    </div>
  );
}
