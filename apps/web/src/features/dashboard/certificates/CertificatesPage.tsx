import { useBrandName } from '../../../lib/brand';
/**
 * CertificatesPage — P1-8 我的证书
 *
 * 设计:
 *   - 顶部: 统计 (总数 / 课程 / 学位 / 黑客松)
 *   - 4 tab: 全部 / 课程 / 学位 / 黑客松
 *   - 证书卡片网格: 缩略图(brutalist 黑底 + serial) + 标题 + 类型 + 编号 + 颁发时间 + 操作(查看/下载/验证)
 *   - 卡片 hover: 提升 shadow + 边框 #171717
 *
 * 响应式:
 *   - < sm: 1 列
 *   - md (768+): 2 列
 *   - lg (1024+): 3 列
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Eye,
  Download,
  ShieldCheck,
  GraduationCap,
  Code2,
  Trophy,
} from 'lucide-react';
import type { Certificate, CertificateType } from '@secondplanet/shared-types';
import { certificatesApi } from '../../../lib/certificatesApi';
import { useToast } from '../../../components/auth/Toast';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { QueryErrorState } from '../../../components/QueryErrorState';
import { cn } from '../../../lib/cn';
import { getCertificateTypeMeta, getCertificateTypeShortLabel } from '../../../lib/certificateMeta.tsx';

type TabKey = 'all' | 'course' | 'degree' | 'hackathon';

interface TabDef {
  key: TabKey;
  label: string;
  icon: React.ReactNode;
}

const TABS: TabDef[] = [
  { key: 'all', label: '全部', icon: <Award className="w-3.5 h-3.5" /> },
  { key: 'course', label: '课程', icon: <GraduationCap className="w-3.5 h-3.5" /> },
  { key: 'degree', label: '学位', icon: <Code2 className="w-3.5 h-3.5" /> },
  { key: 'hackathon', label: '黑客松', icon: <Trophy className="w-3.5 h-3.5" /> },
];

// TYPE_LABEL / TYPE_BG 来自 lib/certificateMeta(集中管理,与 CertificateDetailPage 共享)
export function CertificatesPage() {
  const brand = useBrandName();
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const { showToast } = useToast();

  const { data: certs = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['certificates', 'me'],
    queryFn: () => certificatesApi.getMyCertificates(),
  });

  const filtered = useMemo(() => {
    if (activeTab === 'all') return certs;
    return certs.filter((c) => c.type === activeTab);
  }, [certs, activeTab]);

  const stats = useMemo(() => {
    return {
      all: certs.length,
      course: certs.filter((c) => c.type === 'course').length,
      degree: certs.filter((c) => c.type === 'degree').length,
      hackathon: certs.filter((c) => c.type === 'hackathon').length,
    };
  }, [certs]);

  const handleDownload = (cert: Certificate) => {
    const holderName = cert.holderName || brand + ' 学员';
    const issuedDate = new Date(cert.issuedAt).toLocaleDateString('zh-CN');
    const escapeXml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
    })[char] ?? char);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1130" viewBox="0 0 1600 1130">
      <rect width="1600" height="1130" fill="rgb(250, 249, 246)"/><rect x="45" y="45" width="1510" height="1040" rx="24" fill="rgb(255, 255, 255)" stroke="rgb(5, 150, 105)" stroke-width="8"/><rect x="65" y="65" width="1470" height="1000" rx="16" fill="none" stroke="rgb(231, 228, 220)" stroke-width="2"/>
      <text x="800" y="205" text-anchor="middle" font-family="Arial,sans-serif" font-size="38" font-weight="700" letter-spacing="6" fill="rgb(5, 150, 105)">SECONDPLANET</text>
      <text x="800" y="315" text-anchor="middle" font-family="Arial,sans-serif" font-size="68" font-weight="800" fill="rgb(20, 20, 19)">${escapeXml(getCertificateTypeShortLabel(cert.type))}</text>
      <text x="800" y="455" text-anchor="middle" font-family="Arial,sans-serif" font-size="34" fill="rgb(78, 75, 69)">兹证明</text>
      <text x="800" y="545" text-anchor="middle" font-family="Arial,sans-serif" font-size="54" font-weight="700" fill="rgb(20, 20, 19)">${escapeXml(holderName)}</text>
      <text x="800" y="640" text-anchor="middle" font-family="Arial,sans-serif" font-size="34" fill="rgb(78, 75, 69)">已完成</text>
      <text x="800" y="725" text-anchor="middle" font-family="Arial,sans-serif" font-size="44" font-weight="700" fill="rgb(20, 20, 19)">${escapeXml(cert.title)}</text>
      <text x="800" y="865" text-anchor="middle" font-family="monospace" font-size="26" fill="rgb(78, 75, 69)">${escapeXml(cert.serialNumber)}</text>
      <text x="800" y="930" text-anchor="middle" font-family="Arial,sans-serif" font-size="25" fill="rgb(78, 75, 69)">颁发日期 ${escapeXml(issuedDate)}</text>
      <text x="800" y="1005" text-anchor="middle" font-family="Arial,sans-serif" font-size="22" fill="rgb(78, 75, 69)">验证地址 ${escapeXml(`${window.location.origin}/verify/${cert.serialNumber}`)}</text>
    </svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${cert.serialNumber}.svg`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showToast('证书已下载', 'success');
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* 顶部 */}
        <PageHeader
          icon={<Award className="w-5 h-5 text-cert-700" />}
          title="我的证书"
        />

        {/* 统计卡片 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <StatCard label="总证书" value={stats.all} highlight />
          <StatCard label="课程" value={stats.course} />
          <StatCard label="学位" value={stats.degree} />
          <StatCard label="黑客松" value={stats.hackathon} />
        </div>

        {/* 4 tab */}
        <div className="border-b border-neutral-200/80 mb-6 -mx-4 sm:mx-0">
          <div className="flex items-center gap-1 overflow-x-auto px-4 sm:px-0">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={cn(
                  'px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5',
                  activeTab === t.key
                    ? 'border-brand-700 text-brand-700'
                    : 'border-transparent text-neutral-600 hover:text-neutral-900',
                )}
              >
                {t.icon}
                {t.label}
                <span className="text-xs text-neutral-400">
                  ({t.key === 'all' ? stats.all : stats[t.key]})
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 内容 */}
        {isError ? (
          <QueryErrorState error={error} onRetry={refetch} />
        ) : isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} variant="rectangle" className="h-72 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Award className="w-6 h-6" />}
            title={activeTab === 'all' ? '还没有证书' : `还没有${TABS.find((t) => t.key === activeTab)?.label}证书`}
            description="完成课程或学位后, 证书会自动签发到这里"
            action={
              <Link
                to="/courses"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-700 text-ink-fg rounded-full hover:bg-brand-900 transition-colors text-sm font-medium shadow-sm"
              >
                去完成课程
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((cert) => (
              <CertificateCard
                key={cert.id}
                cert={cert}
                onDownload={() => handleDownload(cert)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// 统计卡片
// ============================================================
function StatCard({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <Card padding="md" variant="default">
      <div className="text-xs text-neutral-600">{label}</div>
      <div
        className={cn(
          'mt-1 text-3xl font-bold',
          highlight ? 'text-brand-700' : 'text-neutral-900',
        )}
      >
        {value}
      </div>
    </Card>
  );
}

// ============================================================
// 证书卡片
// ============================================================
function CertificateCard({
  cert,
  onDownload,
}: {
  cert: Certificate;
  onDownload: () => void;
}) {
  const brand = useBrandName();
  const typeKey = (cert.type as CertificateType) ?? 'course';
  const issuedDate = new Date(cert.issuedAt).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const serialShort = cert.serialNumber.replace(/^OCSG-/, '');

  return (
    <Card padding="none" variant="default" hoverable className="overflow-hidden">
      {/* 证书缩略图(暖色编排 + serial) */}
      <div
        className={cn(
          'relative aspect-[4/3] rounded-t-2xl flex items-center justify-center overflow-hidden',
          getCertificateTypeMeta(typeKey).gradientClass,
        )}
      >
        <div className="relative text-center px-4">
          <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-neutral-0/80 shadow-sm">
            <Award className="w-6 h-6" />
          </div>
          <div className="text-xs font-mono tracking-wider opacity-75 mb-1">
            {brand}
          </div>
          <div className="text-neutral-900 text-base font-bold leading-tight">
            {getCertificateTypeShortLabel(typeKey) ?? '证书'}
          </div>
          <div className="mt-3 inline-block rounded-full bg-neutral-0/80 px-2.5 py-0.5 text-[10px] font-mono tracking-wider text-neutral-700">
            {cert.serialNumber}
          </div>
        </div>
      </div>

      {/* 信息 */}
      <div className="p-4">
        <h3 className="text-sm font-semibold truncate text-neutral-900" title={cert.title}>
          {cert.title}
        </h3>
        <div className="mt-1 text-xs text-neutral-600 flex items-center gap-1.5">
          <span>编号: {serialShort}</span>
        </div>
        <div className="mt-1 text-xs text-neutral-600">
          颁发: {issuedDate}
        </div>
        {cert.holderName && (
          <div className="mt-1 text-xs text-neutral-600">
            持证人: {cert.holderName}
          </div>
        )}

        {/* 操作 */}
        <div className="mt-3 flex items-center gap-1.5">
          <Link
            to={`/dashboard/certificates/${cert.id}`}
            className="flex-1 inline-flex items-center justify-center gap-1 h-8 px-3 text-xs font-medium rounded-full bg-brand-700 text-ink-fg hover:bg-brand-900 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            查看
          </Link>
          <button
            onClick={onDownload}
            className="inline-flex items-center justify-center gap-1 h-8 px-3 text-xs font-medium rounded-full bg-neutral-100 text-neutral-900 hover:bg-neutral-200 transition-colors"
            title="下载 SVG 证书"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">下载</span>
          </button>
          <Link
            to={`/verify/${cert.serialNumber}`}
            className="inline-flex items-center justify-center gap-1 h-8 px-3 text-xs font-medium rounded-full bg-info-100 text-info-700 hover:bg-info-500/20 transition-colors"
            title="公开验证"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">验证</span>
          </Link>
        </div>
      </div>
    </Card>
  );
}
