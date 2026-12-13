# OpenGravity 线上测试手册（QA Test Guide）

> 线上站点 **https://www.secondplanet.cc 本身就是测试环境**，数据可直接折腾。
> 本文档 2026-11-29 随 v1.12.1 上线更新，所有账号与接口均经过生产实测。

---

## 1. 测试环境与链接

| 链接 | 用途 |
|------|------|
| https://www.secondplanet.cc | 站点首页 |
| https://www.secondplanet.cc/hackathons | 黑客松列表（本期重点功能） |
| https://www.secondplanet.cc/admin | 管理后台（需管理员账号） |
| https://www.secondplanet.cc/api/v1/health/ready | 就绪探针，预期 `{"status":"ok"}` |
| https://www.secondplanet.cc/healthz | 存活探针，预期返回 `ok` |

专用验收场：**「测试专用黑客松（QA 验收场）」**（列表页可见，描述注明"请随意报名/审核/提交/评分"），随意操作，不用清理。

## 2. 测试账号（生产库已绑定，实测可登录）

| 账号 | 密码 | 角色 | 用途 |
|------|------|------|------|
| `test-admin@secondplanet.cc` | `admin123` | 管理员 | 管理后台、审核、统计、运维接口 |
| `test-admin2@secondplanet.cc` | `Sp@Test2026!` | 管理员 | 第二个管理员，测权限边界 / 双管理员协作 |
| `test-instructor@secondplanet.cc` | `Sp@Test2026!` | 讲师 | 讲师后台、课程创作、审核队列 |
| `test-student@secondplanet.cc` | `123456` | 学员 | 学员端全部流程（报名/提交/学习） |
| `test-newcomer@secondplanet.cc` | `Sp@Test2026!` | 学员 | 0 积分 / 1 级，空状态与新手引导测试 |
| `test-veteran@secondplanet.cc` | `Sp@Test2026!` | 学员 | 2000 积分 / 5 级，进度条 / 徽章 / 积分流水测试 |
| `test-participant@secondplanet.cc` | `Sp@Test2026!` | 学员 | 150 积分 / 2 级，已标记黑客松参赛者 |

账号状态（2026-11-30 建号并验证）：

| 账号 | level | points | 黑客松参赛标记 |
|------|-------|--------|---------------|
| `test-admin@secondplanet.cc` | 1 | 0 | 是 |
| `test-admin2@secondplanet.cc` | 1 | 0 | 否 |
| `test-instructor@secondplanet.cc` | 1 | 0 | 否 |
| `test-student@secondplanet.cc` | 1 | 50 | 是 |
| `test-newcomer@secondplanet.cc` | 1 | 0 | 否 |
| `test-veteran@secondplanet.cc` | 5 | 2000 | 是 |
| `test-participant@secondplanet.cc` | 2 | 150 | 是 |

新建账号密码规则：至少 12 位，含大写字母、小写字母、数字和符号。通过管理员 API（`POST /api/v1/users`）建的号首次登录不会强制改密。

## 3. 登录方式

### 网页登录
1. 打开 https://www.secondplanet.cc ，右上角「登录」；
2. 输入上表账号密码；管理员登录后访问 `/admin` 进后台。

### 管理后台链接速查（全部需管理员登录，2026-11-30 实测可达）

| 链接 | 页面 |
|------|------|
| `https://www.secondplanet.cc/admin` | 后台入口 |
| `https://www.secondplanet.cc/admin/dashboard` | 数据看板 |
| `https://www.secondplanet.cc/admin/courses` | 课程管理 |
| `https://www.secondplanet.cc/admin/instructors` | 讲师管理 |
| `https://www.secondplanet.cc/admin/degrees` | 学习路径 |
| `https://www.secondplanet.cc/admin/users` | 用户管理 |
| `https://www.secondplanet.cc/admin/hackathons` | 黑客松管理 |
| `https://www.secondplanet.cc/admin/hackathons/a27f1569-7e51-47d9-bf2e-614cf8cf9e98` | 黑客松编辑器（测试黑客松） |
| `https://www.secondplanet.cc/admin/hackathons/a27f1569-7e51-47d9-bf2e-614cf8cf9e98/people` | 黑客松人员页（测试黑客松） |
| `https://www.secondplanet.cc/admin/hackathons/f25d370d-f2d9-4971-9049-ca4c25521dee` | 黑客松编辑器（QA 验收场） |
| `https://www.secondplanet.cc/admin/hackathons/f25d370d-f2d9-4971-9049-ca4c25521dee/people` | 黑客松人员页（QA 验收场） |
| `https://www.secondplanet.cc/admin/enterprise` | 企业咨询 |
| `https://www.secondplanet.cc/admin/badges` | 徽章管理 |
| `https://www.secondplanet.cc/admin/reviews` | 评价管理 |
| `https://www.secondplanet.cc/admin/audit` | 审计日志 |
| `https://www.secondplanet.cc/admin/ai` | AI 配置 |
| `https://www.secondplanet.cc/admin/settings` | 系统设置 |

`/admin/cms` → `/admin/settings`，`/admin/audit-logs` → `/admin/audit`（重定向）。

### API 登录（拿 Token 调接口）
```bash
curl -X POST https://www.secondplanet.cc/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test-admin@secondplanet.cc","password":"admin123"}'
# 返回 { "accessToken": "eyJ...", "user": {...} }，后续请求带：
#   -H "Authorization: Bearer <accessToken>"
```

## 4. 三分钟冒烟（复制即可跑）

```bash
BASE=https://www.secondplanet.cc
# 1) 健康检查
curl -s $BASE/healthz; echo
curl -s $BASE/api/v1/health/ready; echo

# 2) 登录拿 token
TOKEN=$(curl -s -X POST $BASE/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test-admin@secondplanet.cc","password":"admin123"}' \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['accessToken'])")

# 3) 管理端指标（验证管理员权限链路）
curl -s "$BASE/api/v1/admin/ai-course-metrics" -H "Authorization: Bearer $TOKEN"; echo

# 4) 黑客松公开列表
curl -s "$BASE/api/v1/hackathons?page=1&limit=5" | head -c 500; echo
```

预期：healthz 返回 `ok`；ready 返回 `{"status":"ok",...}`；metrics 返回 200 JSON；列表返回黑客松数组。

## 5. 黑客松报名功能测试手册（重点）

### 5.1 学员端流程（test-student 账号）

1. **浏览**：`/hackathons` 打开列表 → 点进「测试专用黑客松（QA 验收场）」详情页。
   - 检查点：详情页无「组建队伍 / 加入队伍」入口（组队功能 v1.12 已整体下线，作品为个人制）。
2. **报名**：点「立即报名」，填写报名表单 → 提交。
   - QA 场表单含**全部七种题型（含文件上传）**，每种都填一遍，文件上传一个真实附件。
   - API 方式：`POST /api/v1/hackathons/:id/register`，body `{"answers":[{"fieldId":"...","value":"..."}]}`。
3. **查看我的报名**：个人中心/报名记录，状态应为「待审核 / 已报名」。
   - API：`GET /api/v1/hackathons/:id/my-registration`。
4. **取消报名**：在报名记录里取消。
   - API：`POST /api/v1/hackathons/:id/cancel`。
   - 检查点：取消后前台「N 人已报名」数字同步 −1（见 5.3 口径一致性）。
5. **重新报名**：可再次报名，流程同 2。

### 5.2 管理端流程（test-admin 账号）

1. **进入后台**：登录后访问 `/admin` → 黑客松管理 → 点进 QA 验收场。
2. **报名审核**：审核列表标题应显示「共 N 条 · 有效报名 M · 已取消 K」，另有审核状态概览条与「报名状态」列（有效报名 / 已取消 / 已签到），每页 50 条。
   - 对学员的报名执行 通过 / 拒绝 / 候补 / 签到 操作，学员端状态应同步变化。
   - 审核通过/拒绝接口：`PATCH /api/v1/hackathons/:id/registrations/:registrationId/review`。
   - 附件下载（文件上传题）：`GET /api/v1/hackathons/:id/registrations/:registrationId/attachments/:fieldId`。
3. **邀请与报名概览**：人员邀请面板有「邀请与报名概览」统计区，邀请成功人数与记录条数并列显示，并标注口径说明（记录条数含通用链接每次接受各建一条，人数按去重受邀者计）。
   - 统计接口：`GET /api/v1/hackathons/:id/invitations/summary`、`GET /api/v1/hackathons/:id/registrations/summary`（需管理员 token）。

### 5.3 一致性检查点（v1.12 修复重点）

| 检查项 | 通过标准 |
|--------|----------|
| 前台「N 人已报名」 vs 后台「有效报名 M」 | 数字一致（同口径 `status='registered'`） |
| 后台标题「共 N 条」 | 等于真实报名总数（不再固定显示 20，含已取消） |
| 取消报名后 | 前台 N −1，后台有效报名 −1、已取消 +1 |
| 邀请统计 | 「邀请成功人数」= 去重受邀者数；「记录条数」≥ 人数（通用链接可多次接受） |
| 审核操作后 | 学员端报名状态即时同步 |

### 5.4 组队功能已下线的确认

- 学员端详情页无队伍卡片/组队入口；
- 旧接口 `GET /api/v1/hackathons/:id/teams` 返回 404；
- 报名表单、作品提交、评分与获奖均为个人制。

### 5.5 渠道标签（v1.13：合作 / 自由报名）

- 每个黑客松有渠道属性：`open`（自由报名）或 `partner`（合作黑客松）；
- 学员端：列表卡片与详情页标题旁显示「自由报名」或「合作」徽章；
- 管理端：创建/编辑黑客松的表单有「渠道」下拉，管理列表有渠道列；
- API 响应（列表/详情）均带 `channel` 字段。

### 5.6 黑客松用户标记（v1.13）

- 用户一旦报名过任意黑客松（含历史已取消的报名），数据库 `users.is_hackathon_participant` 置 1，并在其后的每次登录时自动校准；
- 管理端用户列表（`/admin` → 用户管理）：黑客松用户行内显示「黑客松」徽章，筛选下拉支持「只看黑客松用户 / 只看非黑客松用户」；
- 与外部平台共享用户时，用此标记区分来源，避免看混。

## 6. 其他学员端功能快测

| 模块 | 路径 | 检查点 |
|------|------|--------|
| 课程学习 | 首页课程卡片 | 详情→章节→完成课时，进度条增长 |
| AI 练习 | 课程内练习 | 提交答案有反馈，积分入账（积分明细） |
| 积分/等级 | 个人中心 | 积分变动与等级提升正确 |
| 徽章 | 个人中心 | 达成条件后点亮 |

## 7. 注意事项

- **Swagger / API 文档**：生产环境不开放，仅本地开发环境提供（启动 API 后访问 `/api/docs`）。
- **接口限流**：登录、报名等接口有频率限制（如报名 20 次/分钟），批量压测请放本地环境。
- **账号密码**：为公开测试账号，不要存放任何真实个人数据；生产数据库另有真实管理员账号，勿动。
- **服务状态**：随时可用第 4 节的冒烟脚本确认；如发现 502/404 大面积异常，先查 `/api/v1/health/ready` 的各组件状态。
