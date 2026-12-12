import { useEffect, useMemo, useState, type JSX } from 'react';
import { BookOpen } from 'lucide-react';
import { cn } from '../../lib/cn';
import { parseStringList } from '../../lib/courseTags';

/**
 * 封面组件：
 *   - 优先使用真实的自定义/上传封面图（过滤掉包含 "SECONDPLANET" 的种子 SVG 占位图）；
 *   - 其余使用 /images/editorial/*.png 统一画风的工作室 3D 雕塑静物插画。
 */

export interface CourseCoverArtProps {
  title: string;
  thumbnail?: string | null;
  tags?: string;
  topicLabel?: string;
  priceLabel?: string;
  variant?: 'card' | 'detail';
  className?: string;
}

// Preserve the CMS preset keys, including the ones in existing activities.
// Custom images always keep their original URL.
const themes = [
  ['rag', 'RAG 检索构建'],
  ['agent', 'AI Agent 创意'],
  ['llm', 'LLM 应用开发'],
  ['multimodal', '多模态创新'],
  ['finetune', '开源模型微调'],
  ['edu', 'AI 教育工具'],
] as const;
const artwork = new URL('./gravity-posters.svg', import.meta.url).href;
function presets(suffix: string) {
  return themes.map(([id, label]) => ({ label, url: '/images/hackathons/poster-' + id + suffix + '.png' }));
}
export const HACKATHON_POSTER_PRESETS = presets('');
export const HACKATHON_PORTRAIT_POSTER_PRESETS = presets('-portrait');

export function posterImage(url: string) {
  const theme = themes.find(
    ([id]) =>
      url === '/images/hackathons/poster-' + id + '.png' ||
      url === '/images/hackathons/poster-' + id + '-portrait.png',
  );
  return theme ? artwork + '#' + theme[0] + (url.endsWith('-portrait.png') ? '-portrait' : '') : url;
}

/** 种子数据里的封面是自动生成的 SVG（深色底 + "SECONDPLANET" 等宽字），视为占位图 */
function isGeneratedPlaceholder(url: string): boolean {
  if (!url.startsWith('data:image/svg+xml')) return false;
  try {
    return decodeURIComponent(url).includes('SECONDPLANET');
  } catch {
    return url.includes('SECONDPLANET');
  }
}

export function isRealCoverImage(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\/|^\/|^data:image\//.test(trimmed) && !isGeneratedPlaceholder(trimmed);
}

function hashTitle(input: string, seed = 0): number {
  let hash = 2166136261 ^ seed;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function resolveHackathonArtworkIndex(title: string, seed = 0): number {
  const haystack = title.toLowerCase();
  if (/(rag|检索|知识)/.test(haystack)) return 0;
  if (/(agent|创意|马拉松|mcp)/.test(haystack)) return 1;
  if (/(多模态|multimodal|视觉|音频)/.test(haystack)) return 3;
  if (/(微调|finetune|开源模型)/.test(haystack)) return 4;
  if (/(教育|edu|学习)/.test(haystack)) return 5;
  if (/(llm|大模型|语言|应用)/.test(haystack)) return 2;
  return hashTitle(haystack, seed) % themes.length;
}

export function resolveHackathonArtwork(title: string, seed = 0): string {
  return artwork + '#' + themes[resolveHackathonArtworkIndex(title, seed)][0];
}

export function resolveHackathonPortraitArtwork(title: string, seed = 0): string {
  return resolveHackathonArtwork(title, seed) + '-portrait';
}

function resolveCourseArtwork(title: string, tags?: string): string {
  const normalizedTags = parseStringList(tags).join(' ');
  const haystack = `${title} ${normalizedTags}`.toLowerCase();
  if (/(多模态|视觉|语音|multimodal|audio|video)/.test(haystack)) {
    return '/images/editorial/course-multimodal.png';
  }
  if (/(微调|lora|qlora|vllm|推理|量化|finetune)/.test(haystack)) {
    return '/images/editorial/course-finetune.png';
  }
  if (/(安全|防御|黑客|security|privacy)/.test(haystack)) {
    return '/images/editorial/course-security.png';
  }
  if (/(agent|mcp|编排|工作流|react|langgraph)/.test(haystack)) {
    return '/images/editorial/course-agent.png';
  }
  if (/(云|基础设施|部署|serving|cloud|infra)/.test(haystack)) {
    return '/images/editorial/course-cloud.png';
  }
  return '/images/editorial/course-rag.png';
}

export function CourseCoverArt({
  title,
  thumbnail,
  tags,
  topicLabel,
  priceLabel,
  variant = 'card',
  className,
}: CourseCoverArtProps): JSX.Element {
  const customUrl = isRealCoverImage(thumbnail) ? thumbnail.trim() : null;
  const artworkUrl = useMemo(() => resolveCourseArtwork(title, tags), [title, tags]);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setFallbackMode(false);
    setImgFailed(false);
  }, [thumbnail, title, tags]);

  const cleanTopicLabel = useMemo(() => {
    if (!topicLabel) return undefined;
    const first = parseStringList(topicLabel)[0] ?? topicLabel;
    return first.replace(/^[\s[\]"']+|[\s[\]"']+$/g, '').trim() || undefined;
  }, [topicLabel]);

  const src = !fallbackMode && customUrl ? customUrl : artworkUrl;
  const sizeClass = variant === 'detail' ? 'h-44 sm:h-52 w-full rounded-2xl' : 'h-36 w-full rounded-2xl';

  return (
    <div
      className={cn(
        'relative overflow-hidden bg-brand-50 select-none',
        sizeClass,
        src === artworkUrl && 'og-course-cover',
        className,
      )}
    >
      {!imgFailed ? (
        <img
          src={src}
          alt={title}
          onError={() => {
            if (!fallbackMode && customUrl) setFallbackMode(true);
            else setImgFailed(true);
          }}
          className={cn(
            'w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]',
            src === artworkUrl && 'og-course-art',
          )}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 text-neutral-400">
          <BookOpen className="w-7 h-7" strokeWidth={1.5} />
        </div>
      )}

      {(cleanTopicLabel || priceLabel) && (
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2 pointer-events-none">
          {cleanTopicLabel ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-neutral-0/90 backdrop-blur-sm text-neutral-800 border border-neutral-200/70 text-[11px] font-medium shadow-sm truncate max-w-[65%]">
              {cleanTopicLabel}
            </span>
          ) : (
            <span />
          )}
          {priceLabel && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-neutral-0/90 backdrop-blur-sm text-neutral-900 border border-neutral-200/70 text-[11px] font-semibold shadow-sm">
              {priceLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
