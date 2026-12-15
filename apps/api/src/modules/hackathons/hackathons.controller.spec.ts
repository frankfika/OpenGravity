import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { ForbiddenException } from '@nestjs/common';
import { HackathonsController } from './hackathons.controller';
import { HackathonsService } from './hackathons.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { SubmissionStatus, UserRole } from '@prisma/client';

/**
 * P1-3: 黑客松评审链路此前只有 service 没有 controller 路由,
 * 导致评审不可达、黑客松证书永远签不出来。
 * 这里锁住"路由存在 + 登录守卫 + 权限由 service 判定 + 评审结果发证"。
 */
describe('HackathonsController — 评审路由 (P1-3)', () => {
  const service = {
    judgeSubmission: jest.fn(),
  } as unknown as HackathonsService;

  let controller: HackathonsController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HackathonsController],
      providers: [
        { provide: HackathonsService, useValue: service },
        { provide: Reflector, useValue: new Reflector() },
      ],
    }).compile();
    controller = module.get<HackathonsController>(HackathonsController);
  });
  it('judgeSubmission 路由存在, 并把评审人身份传给 service', async () => {
    (service.judgeSubmission as jest.Mock).mockResolvedValue({ id: 's1', score: 90 });

    const result = await controller.judgeSubmission(
      'h1',
      's1',
      { score: 90, status: SubmissionStatus.winner },
      { user: { userId: 'judge-1', role: 'instructor' } },
    );

    expect(result).toEqual({ id: 's1', score: 90 });
    expect(service.judgeSubmission).toHaveBeenCalledWith(
      'h1',
      's1',
      { score: 90, status: SubmissionStatus.winner },
      'judge-1',
      'instructor',
    );
  });

  it('评审路由挂在 JwtAuthGuard 上(未登录不可达)', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      HackathonsController.prototype.judgeSubmission,
    );
    expect(guards).toContain(JwtAuthGuard);
  });

  it('非评委调用时 service 抛 Forbidden, 路由不吞异常', async () => {
    (service.judgeSubmission as jest.Mock).mockRejectedValue(
      new ForbiddenException('你不是该黑客松的评委, 无法评审作品'),
    );

    await expect(
      controller.judgeSubmission(
        'h1',
        's1',
        { score: 90 },
        { user: { userId: 'random-user', role: 'student' } },
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});

/**
 * P1-4: 评委名单 CRUD 此前只有 service 没有路由 → judges.userId 写不进去 →
 * assertCanJudge 认不出评委 → 评审链路断在第一步。
 * 这里锁住"4 条路由可达 + 登录守卫 + admin/该活动评委权限 + Forbidden 不被吞"。
 */
describe('HackathonsController — 评委名单路由 (P1-4)', () => {
  const service = {
    listJudges: jest.fn(),
    addJudge: jest.fn(),
    updateJudge: jest.fn(),
    removeJudge: jest.fn(),
  } as unknown as HackathonsService;

  let controller: HackathonsController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HackathonsController],
      providers: [
        { provide: HackathonsService, useValue: service },
        { provide: Reflector, useValue: new Reflector() },
      ],
    }).compile();
    controller = module.get<HackathonsController>(HackathonsController);
  });

  it('list / create / update / remove 4 条路由都存在并转发到 service', async () => {
    (service.listJudges as jest.Mock).mockResolvedValue([{ id: 'j1', name: '评委 A' }]);
    (service.addJudge as jest.Mock).mockResolvedValue({ id: 'j1', name: '评委 A' });
    (service.updateJudge as jest.Mock).mockResolvedValue({ id: 'j1', name: '评委 A2' });
    (service.removeJudge as jest.Mock).mockResolvedValue({ message: 'Judge deleted' });

    const adminReq = { user: { userId: 'admin-1', role: 'admin' } };

    await expect(controller.listJudges('h1', adminReq)).resolves.toEqual([
      { id: 'j1', name: '评委 A' },
    ]);
    await expect(
      controller.addJudge('h1', { name: '评委 A', userId: 'u-9' } as never, adminReq),
    ).resolves.toEqual({ id: 'j1', name: '评委 A' });
    await expect(
      controller.updateJudge('h1', 'j1', { name: '评委 A2' } as never, adminReq),
    ).resolves.toEqual({ id: 'j1', name: '评委 A2' });
    await expect(controller.removeJudge('h1', 'j1', adminReq)).resolves.toEqual({
      message: 'Judge deleted',
    });

    expect(service.listJudges).toHaveBeenCalledWith('h1');
    expect(service.addJudge).toHaveBeenCalledWith('h1', { name: '评委 A', userId: 'u-9' });
    expect(service.updateJudge).toHaveBeenCalledWith('h1', 'j1', { name: '评委 A2' });
    expect(service.removeJudge).toHaveBeenCalledWith('h1', 'j1');
  });

  it('评委名单的 4 条路由都挂在 JwtAuthGuard 上(未登录不可达)', () => {
    for (const method of ['listJudges', 'addJudge', 'updateJudge', 'removeJudge'] as const) {
      const guards = Reflect.getMetadata(
        '__guards__',
        HackathonsController.prototype[method],
      );
      expect(guards).toContain(JwtAuthGuard);
    }
  });

  it('该活动的评委(judges.userId 命中)只保留只读权限: 可 list, 不可增删改', async () => {
    (service.listJudges as jest.Mock).mockResolvedValue([
      { id: 'j1', name: '评委 A', userId: 'judge-1' },
    ]);

    const judgeReq = { user: { userId: 'judge-1', role: 'instructor' } };
    // 只读: 评委仍可查看名单
    await expect(controller.listJudges('h1', judgeReq)).resolves.toHaveLength(1);

    // P0-01: 写操作收窄为 admin-only —— 评委不能再把任意账号绑成评委
    await expect(
      controller.addJudge('h1', { name: '评委 B' } as never, judgeReq),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      controller.updateJudge('h1', 'j1', { name: '评委 B' } as never, judgeReq),
    ).rejects.toThrow(ForbiddenException);
    await expect(controller.removeJudge('h1', 'j1', judgeReq)).rejects.toThrow(ForbiddenException);

    expect(service.addJudge).not.toHaveBeenCalled();
    expect(service.updateJudge).not.toHaveBeenCalled();
    expect(service.removeJudge).not.toHaveBeenCalled();
  });

  // P0-01: 路由层同样把写接口锁到 admin (RolesGuard + @Roles(admin))
  it('评委名单的写接口挂在 RolesGuard 且要求 admin 角色', () => {
    for (const method of ['addJudge', 'updateJudge', 'removeJudge'] as const) {
      const handler = HackathonsController.prototype[method];
      const guards = Reflect.getMetadata('__guards__', handler);
      expect(guards).toContain(RolesGuard);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([UserRole.admin]);
    }
    // 只读接口保持"admin 或该活动评委"
    const listGuards = Reflect.getMetadata(
      '__guards__',
      HackathonsController.prototype.listJudges,
    );
    expect(listGuards).toContain(JwtAuthGuard);
    expect(listGuards).not.toContain(RolesGuard);
  });

  it('既不是 admin 也不是该活动评委时抛 Forbidden(不吞异常)', async () => {
    (service.listJudges as jest.Mock).mockResolvedValue([
      { id: 'j1', name: '评委 A', userId: 'judge-1' },
    ]);

    await expect(
      controller.listJudges('h1', { user: { userId: 'random-user', role: 'student' } }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      controller.addJudge('h1', { name: 'X' } as never, {
        user: { userId: 'random-user', role: 'student' },
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(service.addJudge).not.toHaveBeenCalled();
  });
});

// ==========================================================================
// P2-01: 高频可刷写入口的具名限流器
// ==========================================================================
describe('HackathonsController — 限流器 (P2-01)', () => {
  it('报名 / 创建作品 两个写入口挂了 short+medium 具名限流', () => {
    const cases: Array<[string, number, number]> = [
      ['register', 2, 1000],
      ['createSubmission', 2, 1000],
    ];
    for (const [method, limit, ttl] of cases) {
      const handler = (HackathonsController.prototype as never as Record<string, object>)[method];
      expect(Reflect.getMetadata('THROTTLER:LIMITshort', handler)).toBe(limit);
      expect(Reflect.getMetadata('THROTTLER:TTLshort', handler)).toBe(ttl);
      expect(Reflect.getMetadata('THROTTLER:LIMITmedium', handler)).toBe(20);
      expect(Reflect.getMetadata('THROTTLER:TTLmedium', handler)).toBe(60000);
    }
  });
});

// ==========================================================================

// ==========================================================================
// 「我的黑客松」路由 —— 「我的学习」页/个人中心用
// ==========================================================================
describe('HackathonsController — 我的报名路由', () => {
  const service = {
    listMyRegistrations: jest.fn(),
  } as unknown as HackathonsService;

  let controller: HackathonsController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HackathonsController],
      providers: [
        { provide: HackathonsService, useValue: service },
        { provide: Reflector, useValue: new Reflector() },
      ],
    }).compile();
    controller = module.get<HackathonsController>(HackathonsController);
  });

  it('listMyRegistrations 把当前登录用户 id 转发给 service', async () => {
    (service.listMyRegistrations as jest.Mock).mockResolvedValue([{ id: 'r1' }]);

    const result = await controller.listMyRegistrations({
      user: { userId: 'u-1', role: 'student' },
    });

    expect(result).toEqual([{ id: 'r1' }]);
    expect(service.listMyRegistrations).toHaveBeenCalledWith('u-1');
  });

  it('我的报名路由挂在 JwtAuthGuard 上(未登录不可达)', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      HackathonsController.prototype.listMyRegistrations,
    );
    expect(guards).toContain(JwtAuthGuard);
  });
});

describe('后台作品和报名数据权限', () => {
  it.each(['listSubmissions', 'exportSubmissions', 'exportRegistrations'] as const)(
    '%s 要求登录并且角色为管理员', (name) => {
      const handler = HackathonsController.prototype[name];
      expect(Reflect.getMetadata('__guards__', handler)).toEqual([JwtAuthGuard, RolesGuard]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([UserRole.admin]);
    },
  );
});
