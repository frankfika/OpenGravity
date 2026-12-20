// ==================== Common Types ====================

export * from './ai-personal-courses';
// Keep runtime schemas as explicit exports. Vite's CommonJS interop cannot
// reliably discover names that TypeScript emits through __exportStar.
export {
  EditableCoursePlanSchema,
  LearningPreferencesSchema,
  type EditableCoursePlan,
} from './ai-personal-course-schema';

// 学习偏好枚举 + 缺省值 —— 唯一事实源 (API DTO / service 都从这里取)
export {
  LEARNING_EXPLANATION_STYLES,
  LEARNING_DEPTHS,
  LEARNING_GOAL_TYPES,
  LEARNING_LANGUAGES,
  DEFAULT_LEARNING_PREFERENCES,
  type ExplanationStyle,
  type LearningDepth,
  type LearningGoalType,
  type LearningLanguage,
} from './ai-personal-course-schema';

// 通知类型 —— 唯一事实源 (API 与 web 共用)
export { NOTIFICATION_TYPES, type NotificationType } from './notifications';

export type CostType = 'free' | 'paid' | 'charity';

export type CourseLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';

export type UserRole = 'admin' | 'student' | 'instructor';

export type CourseStatus = 'draft' | 'published' | 'archived';

// Prisma enum CourseType (prisma/schema.prisma `enum CourseType`)
export type CourseType = 'own' | 'partner' | 'public' | 'third_party';

// Prisma enum CourseOrigin (prisma/schema.prisma `enum CourseOrigin`)
export type CourseOrigin = 'platform' | 'ai_personal';

// Prisma enum CourseVisibility (prisma/schema.prisma `enum CourseVisibility`)
export type CourseVisibility = 'public' | 'private' | 'unlisted';

// Prisma enum CourseInstructorRole (prisma/schema.prisma `enum CourseInstructorRole`)
export type CourseInstructorRole = 'instructor' | 'mentor';

export type ResourceType = 'pdf' | 'code' | 'link' | 'video' | 'audio';

export type OrderStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'refunded';

export type OrderType = 'course' | 'degree';

// P2-2: 支付方式 (新加, 从 Order.paymentMethod String 升级为 enum)
export type PaymentMethod = 'wechat' | 'alipay' | 'stripe';

export type EnrollmentSource = 'direct' | 'degree' | 'hackathon' | 'promotion' | 'order';

export type ProgressStatus = 'not_started' | 'in_progress' | 'completed';

export type HackathonStatus = 'upcoming' | 'active' | 'judging' | 'finished' | 'cancelled';

export type HackathonChannel = 'open' | 'partner';

export type RegistrationStatus = 'registered' | 'cancelled' | 'checked_in';

export type SubmissionStatus = 'draft' | 'submitted' | 'under_review' | 'shortlisted' | 'winner' | 'rejected';

export type ProjectDifficulty = 'beginner' | 'intermediate' | 'advanced' | 'expert';

export type ProjectType =
  | 'model_deployment'
  | 'model_training'
  | 'model_inference'
  | 'api_integration'
  | 'notebook'
  | 'sandbox'
  | 'repository'
  | 'csghub_space';

export type CompletionStatus = 'in_progress' | 'completed' | 'skipped';

// P2-2: 6 个新 enum (CertificateType 已在 P1-8 处定义)
// 通知类型 —— 已收敛到 ./notifications (NOTIFICATION_TYPES + NotificationType)
// AI 聊天角色
export type ChatMessageRole = 'user' | 'assistant' | 'system';
// 学习事件类型
export type LearningEventType = 'play' | 'pause' | 'seek' | 'complete' | 'replay' | 'skip' | 'note';

export type BadgeCriteriaType =
  | 'course_completed'
  | 'lessons_completed'
  | 'streak_days'
  | 'first_enrollment'
  | 'practice_completed'
  | 'points_reached'
  | 'course_specific'; // P1 修复(2026-07-24): 完成指定 courseId 课程

/**
 * 徽章嵌套条件 DSL(P1-3):
 *   叶子: { type: BadgeCriteriaType, value?: number }   // value 缺省 = 1
 *   组合: { op: 'and' | 'or' | 'not', rules: BadgeCriteriaRule[] }
 *
 * 后端 BadgesService.evaluateCriteria 会按 op 递归评估;
 * 旧版 criteriaType + criteriaValue 仍兼容(criteriaJson 优先)。
 */
export type BadgeCriteriaOp = 'and' | 'or' | 'not';

export interface BadgeCriteriaRule {
  op?: BadgeCriteriaOp;
  rules?: BadgeCriteriaRule[];
  type?: BadgeCriteriaType;
  value?: number;
  courseId?: string;
}

// ==================== Entity Interfaces ====================

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarUrl?: string;
  passwordResetRequired: boolean;
  /** 黑客松报名用户标记（后台列表筛选/徽章用） */
  isHackathonParticipant: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
  lastLoginAt?: Date | string | null;
}

/**
 * 讲师 / 导师多对多关联
 * (prisma/schema.prisma `model CourseInstructorLink`;
 *  API include 见 apps/api/src/modules/courses/courses.service.ts:39-63,111)
 */
export interface CourseInstructorLink {
  id: string;
  courseId: string;
  instructorId: string;
  role: CourseInstructorRole;
  isPrimary: boolean;
  /** 同 role 内的展示顺序 */
  orderIndex: number;
  createdAt: Date | string;
  /** 讲师展示对象 —— API 以 courseLinks 为权威数据源 */
  instructor?: {
    id: string;
    slug: string;
    name: string;
    nameEn?: string | null;
    title?: string | null;
    headline?: string | null;
    avatarUrl?: string | null;
    company?: string | null;
    publishedAt?: string | null;
  };
}

export interface Course {
  id: string;
  title: string;
  description: string;
  learningPoints: string;
  /**
   * 讲师展示名 —— 兼容旧字符串列;API 优先用 courseLinks 的主讲师名覆盖
   * (apps/api/src/modules/courses/courses.service.ts:186)
   */
  instructor?: string | null;
  /**
   * 讲师 / 导师多对多关联 —— 权威数据源。
   * 旧的死字段 `instructorId` 已于 2026-07-24 移除
   * (prisma/schema.prisma `model Course` 注释: 「讲师/导师多对多 (替代死字段 instructorId)」)
   */
  courseLinks?: CourseInstructorLink[];
  /** 讲师 ID 列表 (从 courseLinks 派生) */
  instructorIds?: string[];
  level: CourseLevel;
  duration: string;
  thumbnail: string;
  tags: string;
  costType: CostType;
  price: number;
  status: CourseStatus;
  courseType: CourseType;
  visibility: CourseVisibility;
  origin: CourseOrigin;
  categoryId?: string | null;
  industryId?: string | null;
  externalUrl?: string | null;
  sourceVideoUrl?: string | null;
  sourcePlatform?: string | null;
  ownerUserId?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface Chapter {
  id: string;
  courseId: string;
  title: string;
  description?: string | null;
  orderIndex: number;
  createdAt: Date | string;
}

export interface Lesson {
  id: string;
  chapterId: string;
  title: string;
  description?: string | null;
  videoUrl?: string | null;
  videoDuration?: number | null;
  orderIndex: number;
  isPreview: boolean;
  estimatedMinutes?: number;
  isHidden?: boolean;
  deletedAt?: Date | string | null;
  createdAt: Date | string;
}

export interface Resource {
  id: string;
  lessonId: string;
  title: string;
  url: string;
  type: ResourceType;
  isLocked: boolean;
  createdAt: Date | string;
}

export interface NanoDegree {
  id: string;
  title: string;
  description: string;
  learningPoints: string;
  price: number;
  icon: string;
  costType: CostType;
  thumbnail?: string | null;
  status: CourseStatus;
  createdAt: Date | string;
  updatedAt: Date | string;
}

/** 学习路径上的单门课程（带步骤序号、统计） */
export interface DegreePathCourse {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  level: CourseLevel;
  duration: string;
  instructor: string;
  tags: string;
  costType: CostType;
  price: number;
  orderIndex: number;
  stepNumber: number;
  /** 课程内的模块数量（后端仍以 chapter 存储，展示层不再称为章节） */
  moduleCount: number;
  lessonCount: number;
  /** @deprecated 展示层请使用 moduleCount */
  chapterCount?: number;
  learnerCount: number;
}

/** 学位的学习路径统计 */
export interface DegreeStats {
  courseCount: number;
  totalLessons: number;
  /** @deprecated 展示层请使用 totalLessons */
  totalChapters?: number;
  totalLearners: number;
  estimatedHours: number;
}

/** 学位详情（学习路径式） */
export interface NanoDegreeWithPath extends NanoDegree {
  courses: DegreePathCourse[];
  stats: DegreeStats;
}

/** 订单中关联的课程/学位摘要 */
export interface OrderItemRef {
  id: string;
  title: string;
  thumbnail?: string | null;
  // P1-8 起包含更多字段(便于订单页直接展示)
  level?: CourseLevel;
  costType?: CostType;
  price?: number;
}

export interface OrderWithItems extends Order {
  course?: OrderItemRef | null;
  degree?: OrderItemRef | null;
}

/** 创建订单请求 */
export interface CreateOrderRequest {
  type: OrderType;
  courseId?: string;
  degreeId?: string;
  paymentMethod?: string;
}

/** 创建订单响应（免费品会直接注册并返回 enrollment） */
export interface CreateOrderResponse {
  enrolled: boolean;
  enrollment?: Enrollment;
  order?: OrderWithItems;
}

export interface Enrollment {
  id: string;
  userId: string;
  courseId?: string | null;
  degreeId?: string | null;
  enrolledAt: Date | string;
  expiresAt?: Date | string | null;
  source: EnrollmentSource;
}

export interface Order {
  id: string;
  userId: string;
  type: OrderType;
  courseId?: string | null;
  degreeId?: string | null;
  amount: number;
  currency: string;
  status: OrderStatus;
  paymentMethod?: string | null;
  transactionId?: string | null;
  paidAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ProgressRecord {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  status: ProgressStatus;
  completedAt?: Date | string | null;
  lastPosition?: number | null;
  updatedAt: Date | string;
}

export type RegistrationMode = 'internal' | 'external';
export type ReviewStatus = 'pending' | 'approved' | 'waitlisted' | 'rejected';
export type HackathonFormFieldType = 'text' | 'textarea' | 'select' | 'multiselect' | 'number' | 'url' | 'file';

export interface HackathonFormField {
  id: string;
  label: string;
  type: HackathonFormFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
  maxLength?: number;
}

export interface UploadedFileMeta {
  key: string;
  name: string;
  size: number;
  mimeType: string;
  /** 服务端盖章的上传者 id; 客户端不应自行填写 */
  uploadedBy?: string;
}

export interface HackathonSubmissionConfig {
  enabled: boolean;
  fields: Record<'demoUrl' | 'repoUrl' | 'videoUrl' | 'attachments', {
    enabled: boolean;
    required: boolean;
  }>;
}

export interface Hackathon {
  id: string;
  title: string;
  tagline?: string | null;
  description: string;
  bannerUrl?: string | null;
  portraitBannerUrl?: string | null;
  status: HackathonStatus;
  /** 发布态: false = 已下架，公开列表/详情/分享页不可见，后台仍可管理 */
  published?: boolean;
  /** 渠道: open=自由报名, partner=合作黑客松 */
  channel?: HackathonChannel;
  startDate: Date | string;
  endDate: Date | string;
  registerStartAt?: Date | string | null;
  registerDeadline?: Date | string | null;
  submissionDeadline?: Date | string | null;
  location?: string | null;
  rules?: string | null;
  isFeatured?: boolean;
  featuredOrder?: number;
  eventFormat?: 'online' | 'offline' | 'hybrid' | null;
  submissionConfig?: HackathonSubmissionConfig | null;
  submissionRequirements?: string | null;
  prizes?: string | null;
  organizerId?: string | null;
  registrationUrl?: string | null;
  registrationLabel?: string | null;
  registrationMode: RegistrationMode;
  registrationFields?: HackathonFormField[] | null;
  allowInvitations?: boolean;
  inviteRewardEnabled?: boolean;
  inviteRewardPoints?: number;
  inviteRewardText?: string | null;
  inviteRewardMaxCount?: number | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface HackathonRegistration {
  id: string;
  hackathonId: string;
  userId: string;
  status: RegistrationStatus;
  registeredAt: Date | string;
  checkedInAt?: Date | string | null;
  answers?: Record<string, unknown> | null;
  formSnapshot?: HackathonFormField[] | null;
  reviewStatus: ReviewStatus;
  reviewNote?: string | null;
  reviewedAt?: Date | string | null;
  reviewedById?: string | null;
  /**
   * 报名人 —— 只有后台报名列表接口会带 (apps/api/src/modules/hackathons/hackathons.service.ts:564);
   * 「我的报名」接口不 include user (同文件 :517-522), 因此这里必须可选
   */
  user?: { id: string; name: string; email: string };
}

export interface Judge {
  id: string;
  hackathonId: string;
  userId?: string | null;
  name: string;
  title?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  /** 同角色内的展示顺序 (prisma/schema.prisma `model Judge`) */
  orderIndex: number;
  /** 角色: judge | advisor | host (prisma/schema.prisma `model Judge`) */
  role: string;
}

export interface Submission {
  id: string;
  hackathonId: string;
  userId?: string | null;
  title: string;
  description: string;
  demoUrl?: string | null;
  repoUrl?: string | null;
  videoUrl?: string | null;
  materialsUrl?: string | null;
  materialsAccessCode?: string | null;
  attachments?: UploadedFileMeta[] | null;
  status: SubmissionStatus;
  score?: number | null;
  feedback?: string | null;
  scoredById?: string | null;
  scoredAt?: Date | string | null;
  scoredBy?: { id: string; name: string; avatarUrl?: string | null } | null;
  submittedAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface Announcement {
  id: string;
  hackathonId: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdAt: Date | string;
}

// ==================== 实践项目 ====================

export interface PracticeProject {
  id: string;
  courseId: string;
  title: string;
  description: string;
  projectUrl: string;
  thumbnailUrl?: string | null;
  difficulty: ProjectDifficulty;
  estimatedTime: number;
  tags?: string | null;
  projectType: ProjectType;
  orderIndex: number;
  requirements?: string | null;
  objectives?: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface PracticeCompletion {
  id: string;
  userId: string;
  projectId: string;
  status: CompletionStatus;
  startedAt: Date | string;
  completedAt?: Date | string | null;
  submissionUrl?: string | null;
  notes?: string | null;
}

// ==================== API Request/Response DTOs ====================

export interface LoginResponse {
  user: User;
  accessToken: string;
}

export interface CreateCourseRequest {
  title: string;
  description: string;
  learningPoints: string;
  instructor: string;
  level: CourseLevel;
  duration: string;
  thumbnail: string;
  tags: string;
  costType: CostType;
  price: number;
  status?: CourseStatus;
}

export interface CreateDegreeRequest {
  title: string;
  description: string;
  learningPoints: string;
  price: number;
  icon: string;
  costType: CostType;
  thumbnail?: string;
  status?: CourseStatus;
}

export interface CreatePracticeProjectRequest {
  courseId: string;
  title: string;
  description: string;
  projectUrl: string;
  thumbnailUrl?: string;
  difficulty: ProjectDifficulty;
  estimatedTime: number;
  tags?: string;
  projectType: ProjectType;
  orderIndex?: number;
  requirements?: string;
  objectives?: string;
  isActive?: boolean;
}

export interface UpdatePracticeProjectRequest extends Partial<CreatePracticeProjectRequest> {}

export interface CompletePracticeRequest {
  submissionUrl?: string;
  notes?: string;
}

// ==================== 游戏化：徽章 / 积分 / 进度 ====================

export interface Badge {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  criteriaType: BadgeCriteriaType;
  criteriaValue: number;
  /** P1-3 嵌套规则 — 优先于 criteriaType + criteriaValue */
  criteriaJson?: BadgeCriteriaRule | null;
  points: number;
  isActive: boolean;
  orderIndex: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

/** 徽章 + 当前用户解锁状态与进度（用于徽章墙展示） */
export interface BadgeWithStatus extends Badge {
  unlocked: boolean;
  unlockedAt?: Date | string | null;
  progress: number; // 已达成量
  target: number; // 目标量（= criteriaValue）
}

export interface PointTransaction {
  id: string;
  userId: string;
  amount: number;
  reason: string;
  refType?: string | null;
  refId?: string | null;
  createdAt: Date | string;
}

/** 当前用户积分与等级概要 */
export interface UserPoints {
  points: number;
  level: number;
  currentLevelPoints: number; // 当前等级起点积分
  nextLevelPoints: number; // 下一等级所需积分
  pointsToNextLevel: number; // 距升级还差多少
  recentTransactions: PointTransaction[];
}

/** 单门课程的学习进度 */
export interface CourseProgress {
  courseId: string;
  totalLessons: number;
  completedLessons: number;
  percent: number; // 0-100
  isCompleted: boolean;
}

/** 个人中心仪表盘统计 */
export interface LearningStats {
  totalCompletedLessons: number;
  weekCompletedLessons: number;
  streakDays: number; // 连续学习天数
  longestStreak: number;
  /** 按天的活动量，用于热力图 */
  activity: { date: string; count: number }[];
}

export interface CreateBadgeRequest {
  code: string;
  name: string;
  description: string;
  icon?: string;
  category?: string;
  criteriaType: BadgeCriteriaType;
  criteriaValue?: number;
  /** P1-3 嵌套规则 — 优先于 criteriaType + criteriaValue */
  criteriaJson?: BadgeCriteriaRule | null;
  points?: number;
  isActive?: boolean;
  orderIndex?: number;
}

export interface UpdateBadgeRequest extends Partial<CreateBadgeRequest> {}

/** 管理员数据看板 */
export interface AdminGamificationStats {
  totalUsers: number;
  activeUsers7d: number; // 近7天有学习活动的用户
  totalLessonsCompleted: number;
  totalBadgesUnlocked: number;
  badgeDistribution: { badgeId: string; name: string; icon: string; count: number }[];
  leaderboard: { userId: string; name: string; points: number; level: number }[];
}

// ==================== 黑客松 DTOs ====================

export interface CreateHackathonRequest {
  title: string;
  tagline?: string | null;
  description: string;
  bannerUrl?: string;
  portraitBannerUrl?: string | null;
  status?: HackathonStatus;
  /** 渠道: open=自由报名(默认), partner=合作 */
  channel?: HackathonChannel;
  startDate: Date | string;
  endDate: Date | string;
  registerStartAt?: Date | string | null;
  registerDeadline?: Date | string | null;
  submissionDeadline?: Date | string | null;
  location?: string;
  rules?: string;
  isFeatured?: boolean;
  featuredOrder?: number;
  eventFormat?: 'online' | 'offline' | 'hybrid' | null;
  submissionConfig?: HackathonSubmissionConfig | null;
  submissionRequirements?: string;
  prizes?: string;
  registrationUrl?: string;
  registrationLabel?: string;
  registrationMode?: RegistrationMode;
  registrationFields?: HackathonFormField[];
  allowInvitations?: boolean;
  inviteRewardEnabled?: boolean;
  inviteRewardPoints?: number;
  inviteRewardText?: string | null;
  inviteRewardMaxCount?: number | null;
  /** 是否公开展示；false = 已下架（公开列表/详情/分享页/邀请链接 404，报名 403） */
  published?: boolean;
}

export interface UpdateHackathonRequest extends Partial<CreateHackathonRequest> {}

export interface RegisterHackathonRequest {
  answers: Record<string, unknown>;
  inviteToken?: string;
}

export interface HackathonRegistrationList {
  items: HackathonRegistration[];
  total: number;
  page: number;
  limit: number;
}

/**
 * 报名统计概览 —— 后台「报名人员」面板用。
 *
 * 口径与前台一致: active 对应 hackathon._count.registrations(status='registered'),
 * 前台详情页显示的「N 人已报名」就是它。cancelled 是用户主动取消的记录,
 * 仍留在库里(带 answers / formSnapshot), total = active + cancelled。
 */
export interface HackathonRegistrationSummary {
  /** 全部报名记录数(含已取消) */
  total: number;
  /** 有效报名数 —— 与前台「N 人已报名」同口径 */
  active: number;
  /** 已取消报名数 */
  cancelled: number;

}

/**
 * 邀请统计概览 —— 后台「人员邀请」面板用。
 *
 * 注意口径: 通用分享链接被受邀者接受时, 系统会为每位受邀者新建一条
 * status='accepted' 的记录(通用链接本身保持可复用), 所以「邀请记录条数」
 * 不等于「邀请人数」。invitees 才是真正通过邀请报名成功的去重人数。
 */
export interface HackathonInvitationSummary {
  /** 邀请记录条数(不含已撤销), 与邀请列表口径一致 */
  total: number;
  /** 已接受 */
  accepted: number;
  /** 待接受 */
  pending: number;
  /** 已撤销 */
  revoked: number;
  /** 通用分享链接数(未指定邮箱的待接受记录) */
  shareLinks: number;
  /** 已发放过奖励的记录数 */
  rewarded: number;
  /** 已发放积分总额 */
  awardedPoints: number;
  /** 通过邀请报名成功的去重人数 */
  invitees: number;
}

export interface CreateSubmissionRequest {
  title: string;
  description: string;
  demoUrl?: string | null;
  repoUrl?: string | null;
  videoUrl?: string | null;
  materialsUrl?: string | null;
  materialsAccessCode?: string | null;
  status?: SubmissionStatus;
  attachments?: UploadedFileMeta[];
}

export interface UpdateSubmissionRequest extends Partial<CreateSubmissionRequest> {}

export interface CreateAnnouncementRequest {
  title: string;
  content: string;
  isPinned?: boolean;
}

/**
 * 「我的黑客松」列表项 —— GET /api/v1/hackathons/registrations/mine
 *
 * 只包含有效报名(已取消 / 软删的记录后端不返回),按报名时间倒序。
 * hackathon.status 已按活动时间归一(judging -> finished, upcoming/active/finished 修正)。
 */
export interface MyHackathonRegistration {
  id: string;
  hackathonId: string;
  status: RegistrationStatus;
  registeredAt: Date | string;
  checkedInAt?: Date | string | null;
  answers?: Record<string, unknown> | null;
  formSnapshot?: HackathonFormField[] | { fields?: HackathonFormField[] } | null;
  reviewStatus: ReviewStatus;
  reviewNote?: string | null;
  reviewedAt?: Date | string | null;
  /** Absent on older servers. An existing submission takes precedence over additional drafts. */
  submissionState?: 'none' | 'draft' | 'submitted';
  hackathon: {
    id: string;
    title: string;
    tagline?: string | null;
    status: HackathonStatus;
    channel?: HackathonChannel | null;
    startDate: Date | string;
    endDate: Date | string;
    location?: string | null;
    bannerUrl?: string | null;
    portraitBannerUrl?: string | null;
    registrationFields?: HackathonFormField[] | null;
    eventFormat?: 'online' | 'offline' | 'hybrid' | null;
    submissionDeadline?: Date | string | null;
    submissionConfig?: HackathonSubmissionConfig | null;
  };
}

export interface HackathonListItem extends Hackathon {
  _count?: {
    registrations?: number;
  };
  organizer?: { id: string; name: string } | null;
  myRegistration?: HackathonRegistration | null;
}

export interface HackathonWithDetails extends Hackathon {
  _count?: {
    registrations?: number;
    submissions?: number;
  };
  organizer?: { id: string; name: string } | null;
  myRegistration?: HackathonRegistration | null;
  judges?: Judge[];
  announcements?: Announcement[];
  submissions?: (Submission & { user?: { id: string; name: string } | null })[];
}

// ==================== API Response Wrappers ====================

export interface ApiResponse<T = any> {
  data?: T;
  message?: string;
  error?: string;
}

// ==================== P1-8 证书 ====================

export type CertificateType = 'course' | 'degree' | 'hackathon';

export interface Certificate {
  id: string;
  userId: string;
  type: CertificateType | string;
  refId: string;
  title: string;
  description?: string | null;
  /** 证书编号 (e.g. "OCSG-2026-COURSE-0001") */
  serialNumber: string;
  issuedAt: Date | string;
  completedAt: Date | string;
  imageUrl?: string | null;
  verifyUrl?: string | null;
  /** JSON 字符串 (mock) */
  metadata?: Record<string, unknown> | null;
  revokedAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  /** P1-8: 后端附带的 holderName (避免前端 join) */
  holderName?: string | null;
  /**
   * 有效性标记 (false = 已撤销)。
   * 仅公开详情接口 `GET /api/v1/certificates/:id` 返回
   * (apps/api/src/modules/certificates/certificates.service.ts:90);
   * 我的证书列表 `GET /api/v1/certificates` 不返回该字段 (同文件 :67-70),
   * 所以必须可选 —— 列表页只能用 `revokedAt` 自行判断撤销态。
   */
  valid?: boolean;
}

export interface VerifyCertificateResult {
  valid: boolean;
  reason?: 'not_found' | 'revoked';
  certificate?: {
    id?: string;
    serialNumber: string;
    title?: string;
    type?: string;
    description?: string | null;
    issuedAt?: Date | string;
    completedAt?: Date | string;
    verifyUrl?: string | null;
    imageUrl?: string | null;
    holderName?: string;
    revokedAt?: Date | string;
  };
}

/** Legacy contact fields are recognized by their explicit name, never by arbitrary text answers. */
export function registrationContactKind(field: { id: string; label: string; type: string }): 'phone' | 'email' | 'contact' | null {
  if (field.type !== 'text') return null;
  const name = `${field.id} ${field.label}`;
  if (/联系方式|微信|wechat|contact/i.test(name)) return 'contact';
  if (/手机号|手机号码|联系电话|phone|mobile|tel\b/i.test(name)) return 'phone';
  if (/邮箱|邮件|email/i.test(name)) return 'email';
  return null;
}
export function normalizeRegistrationContact(value: string): string {
  const compact = value.trim().replace(/[\s()-]/g, '');
  return /^(?:\+?86)?1[3-9]\d{9}$/.test(compact) ? compact.replace(/^\+?86(?=1\d{10}$)/, '') : value.trim().toLowerCase();
}
export function registrationContactError(field: { id: string; label: string; type: string }, value: unknown): string | null {
  const kind = registrationContactKind(field);
  if (!kind || value == null || value === '') return null;
  if (typeof value !== 'string') return `${field.label}必须是文本`;
  const text = value.trim();
  const phone = /^(?:\+?86)?1[3-9]\d{9}$/.test(text.replace(/[\s()-]/g, ''));
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) && text.length <= 254;
  const wechat = /^[a-zA-Z][a-zA-Z0-9_-]{5,19}$/.test(text);
  if (kind === 'phone' && !phone) return '请填写有效的 11 位手机号，可带 +86 区号';
  if (kind === 'email' && !email) return '请填写有效的邮箱，例如 name@example.com';
  if (kind === 'contact' && !phone && !wechat) return '请填写有效手机号或微信号（6–20 位，字母开头，可含数字、下划线或减号）';
  return null;
}

export * from './discovery';
export * from './topics';
export * from './explainer';
export type {
  StudioDeviceCapabilitiesV1,
  StudioDeviceScope,
  StudioDeviceSessionV1,
  StudioWorkReceiptV1,
} from './studio-device';
