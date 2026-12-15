import { describe, expect, it, vi } from 'vitest';
import api from './api';
import { searchAll } from './searchApi';

vi.mock('./api', () => ({ default: { get: vi.fn() } }));
vi.mock('./hackathonsApi', () => ({ hackathonsApi: { getAll: async () => [] } }));
vi.mock('./instructorsApi', () => ({ instructorsApi: { list: async () => ({ items: [] }) } }));

describe('searchAll', () => {
  it.each([true, false])('保留只命中主讲或关联讲师的课程，其他接口失败 %s', async (failed) => {
    const courses = [{ id: 'a', title: '编程', instructor: '林老师' }, { id: 'b', title: '数据分析' }];
    vi.mocked(api.get).mockResolvedValueOnce({ data: courses });
    if (failed) vi.mocked(api.get).mockRejectedValueOnce(new Error('503'));
    else vi.mocked(api.get).mockResolvedValueOnce({ data: [] });
    const result = await searchAll(' 林老师 ');
    expect(api.get).toHaveBeenCalledWith('/api/v1/courses', { params: { search: '林老师' } });
    expect(result.results.map(item => item.href)).toEqual(['/courses/a', '/courses/b']);
    expect(result.counts.course).toBe(2);
    expect(result.hasFailures).toBe(failed);
  });

  it('无命中时课程计数为零', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    expect(await searchAll('无匹配')).toMatchObject({ results: [], counts: { course: 0 }, hasFailures: false });
  });
});
