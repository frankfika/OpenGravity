import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { useAiCourseCapability } from '../ai-courses/aiCourseCapability';
import { aiCoursesApi } from '../ai-courses/aiCoursesApi';
import { learningHomeKeys } from '../ai-courses/queryKeys';

export function useMyRegistrations(enabled = true) {
  const id = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ['hackathons', 'my-registrations', id],
    queryFn: async () => {
      const rows = await hackathonsApi.getMyRegistrations();
      return Array.isArray(rows) ? rows : [];
    },
    enabled,
    staleTime: 60_000,
  });
}

// Mounted only inside authenticated views. Infinite and single-page results must never share a key.
export function useMyActivity() {
  const id = useAuthStore((s) => s.user?.id);
  const aiCoursesEnabled = useAiCourseCapability().data?.enabled === true;
  const home = useInfiniteQuery({
    queryKey: [...learningHomeKeys.all, 'pages', id],
    queryFn: ({ pageParam }) => aiCoursesApi.getLearningHome(pageParam),
    staleTime: 0,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const myHackathons = useMyRegistrations();
  const items = useMemo(() => {
    const merged = home.data?.pages.flatMap((page) => page.items ?? []) ?? [];
    const visible = aiCoursesEnabled ? merged : merged.filter((item) => item.kind !== 'ai_personal');
    return [...new Map(visible.map((item) => [`${item.kind}:${item.id}`, item])).values()];
  }, [aiCoursesEnabled, home.data]);
  return { home, items, aiCoursesEnabled, myHackathons };
}
