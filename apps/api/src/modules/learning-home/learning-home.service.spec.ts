import { Test } from '@nestjs/testing';
import { LearningHomeService } from './learning-home.service';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';

describe('LearningHomeService', () => {
  const prisma = {
    learningProject: { findMany: jest.fn() },
    enrollment: { findMany: jest.fn() },
    aiRuntimeControl: { findUnique: jest.fn() },
  };
  let service: LearningHomeService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        LearningHomeService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(true) } },
      ],
    }).compile();
    service = module.get(LearningHomeService);
    prisma.aiRuntimeControl.findUnique.mockResolvedValue({ personalCoursesDisabled: false });
  });

  it('merges private AI projects and enrolled platform courses by recent activity', async () => {
    prisma.learningProject.findMany.mockResolvedValue([{
      id: 'project-1',
      status: 'ready',
      lastAccessedAt: new Date('2026-08-22T12:00:00Z'),
      activeLessonId: 'ai-lesson',
      course: { title: '我的 AI 课程' },
    }]);
    prisma.enrollment.findMany.mockResolvedValue([{
      id: 'enrollment-1',
      enrolledAt: new Date('2026-08-20T12:00:00Z'),
      course: {
        id: 'course-1',
        title: '平台课程',
        chapters: [{ lessons: [{ id: 'lesson-1' }, { id: 'lesson-2' }] }],
        progressRecords: [{ lessonId: 'lesson-1', status: 'completed', updatedAt: new Date('2026-08-21T12:00:00Z') }],
      },
    }]);

    const result = await service.getHome('user-1');

    expect(result.items).toEqual([
      expect.objectContaining({ id: 'project-1', kind: 'ai_personal', continueHref: '/ai-courses/project-1/learn/ai-lesson' }),
      expect.objectContaining({ id: 'course-1', kind: 'platform', progress: 50, continueHref: '/dashboard/learning/course-1/lessons/lesson-2' }),
    ]);
    expect(prisma.enrollment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ userId: 'user-1', course: { origin: 'platform' } }),
    }));
  });

  it('resumes the most recent visible unfinished lesson and ignores hidden completions', async () => {
    prisma.learningProject.findMany.mockResolvedValue([]);
    prisma.enrollment.findMany.mockResolvedValue([{
      enrolledAt: new Date(),
      course: {
        id: 'c', title: '课程', chapters: [{ lessons: [{ id: 'a' }, { id: 'b' }] }],
        progressRecords: [
          { lessonId: 'hidden', status: 'completed', updatedAt: new Date() },
          { lessonId: 'b', status: 'in_progress', updatedAt: new Date() },
        ],
      },
    }]);
    const result = await service.getHome('u');
    expect(result.items[0]).toMatchObject({ progress: 0, continueHref: '/dashboard/learning/c/lessons/b' });
  });

  // P2: 课时被隐藏/删除后已完成记录仍可能留着, 进度不能超过 100%
  it('clamps the platform course progress to 100 when stale progress records exceed the visible lessons', async () => {
    prisma.learningProject.findMany.mockResolvedValue([]);
    prisma.enrollment.findMany.mockResolvedValue([{
      id: 'enrollment-1',
      enrolledAt: new Date('2026-08-20T12:00:00Z'),
      course: {
        id: 'course-1',
        title: '平台课程',
        chapters: [{ lessons: [{ id: 'lesson-1' }] }],
        progressRecords: [
          { lessonId: 'lesson-1', status: 'completed', updatedAt: new Date('2026-08-21T12:00:00Z') },
          { lessonId: 'hidden-lesson', status: 'completed', updatedAt: new Date('2026-08-21T12:00:00Z') },
        ],
      },
    }]);

    const result = await service.getHome('user-1');

    expect(result.items[0]?.progress).toBe(100);
  });

  it('routes unfinished planning projects back to their plan', async () => {
    prisma.learningProject.findMany.mockResolvedValue([{
      id: 'project-plan',
      status: 'plan_ready',
      lastAccessedAt: null,
      activeLessonId: null,
      course: { title: '待确认课程' },
    }]);
    prisma.enrollment.findMany.mockResolvedValue([]);

    const result = await service.getHome('user-1');

    expect(result.items[0]?.continueHref).toBe('/ai-courses/project-plan/plan');
  });

  it('excludes AI projects when the effective capability is disabled', async () => {
    const module = await Test.createTestingModule({ providers: [
      LearningHomeService,
      { provide: PrismaService, useValue: prisma },
      { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(false) } },
    ] }).compile();
    prisma.enrollment.findMany.mockResolvedValue([]);
    const disabledService = module.get(LearningHomeService);
    await expect(disabledService.getHome('user-1')).resolves.toEqual({ items: [], nextCursor: null });
    expect(prisma.learningProject.findMany).not.toHaveBeenCalled();
    expect(prisma.aiRuntimeControl.findUnique).not.toHaveBeenCalled();
  });

  it('excludes AI projects when the runtime personal-course kill switch is open', async () => {
    prisma.aiRuntimeControl.findUnique.mockResolvedValue({ personalCoursesDisabled: true });
    prisma.enrollment.findMany.mockResolvedValue([]);

    await expect(service.getHome('user-1')).resolves.toEqual({ items: [], nextCursor: null });
    expect(prisma.learningProject.findMany).not.toHaveBeenCalled();
    expect(prisma.enrollment.findMany).toHaveBeenCalled();
  });
});
