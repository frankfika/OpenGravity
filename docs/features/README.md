# 功能域产品文档索引

> OpenGravity 每个功能域一份规格文档。写给产品、研发、QA、销售和客户看。
> 模板见 [`docs/features/README.md`](./README.md)，旅程见 [`docs/user-journeys/`](../user-journeys/README.md)。

## 怎么用这份文档

| 你要做的事 | 看哪份 |
| --- | --- |
| 了解某个功能域做什么、谁能用、规则是什么 | 本目录对应文件 |
| 走一遍完整用户路径（含断点与降级） | [`docs/user-journeys/`](../user-journeys/README.md) |
| 查全部能力的一句话索引 | [`docs/FEATURES.zh-CN.md`](../FEATURES.zh-CN.md) |
| 学术语 | [`docs/GLOSSARY.md`](../GLOSSARY.md) |
| 查后台操作步骤 | [`docs/ADMIN_MANUAL.md`](../ADMIN_MANUAL.md) |
| 查部署与运维 | [`README.md`](../../README.md) · [`CONTRIBUTING.md`](../../CONTRIBUTING.md) |

## 文档清单

### 身份与学习

| 功能域 | 文档 | 覆盖范围 |
| --- | --- | --- |
| 身份与登录 | [`identity-and-sso.md`](./identity-and-sso.md) | 注册登录、OAuth、会话、绑定改密、SAML 现状 |
| 学习工作台 | [`learning-workspace.md`](./learning-workspace.md) | 三栏学习、进度、笔记、AI 助教引用、实践项目 |
| 学位与访问 | [`degrees-and-access.md`](./degrees-and-access.md) | 学位编排、报名授权账本、课程访问策略、学位证书 |
| 黑客松全流程 | [`hackathon-lifecycle.md`](./hackathon-lifecycle.md) | 建赛、报名表单、审核、邀请、提交、评审与发证 |

### 交易与 AI

| 功能域 | 文档 | 覆盖范围 |
| --- | --- | --- |
| 订单与支付 | [`payments-and-orders.md`](./payments-and-orders.md) | 订单状态机、支付与退款真实现状、人工开通、证书发行链 |
| AI 自建课程 | [`ai-course-generation.md`](./ai-course-generation.md) | 蓝图到课时、AI 助教闭环、BYOK 与平台预算、失败降级 |
| AI 运维与成本 | [`ai-operations.md`](./ai-operations.md) | 成本与队列指标、DLQ 重放、告警、预算闸门、Provider 验证 |
| 上传与导入 | [`uploads-and-imports.md`](./uploads-and-imports.md) | 预签名上传、scope 配额、访问校验、URL 导入课程 |

### 平台与治理

| 功能域 | 文档 | 覆盖范围 |
| --- | --- | --- |
| 管理后台 | [`admin-console.md`](./admin-console.md) | 后台页面、KPI 定义、审计日志、权限模型 |
| 白标与 CMS | [`white-label-cms.md`](./white-label-cms.md) | 配置表、导航页脚、i18n、枚举翻译、生效与缓存 |

## 两条必须先知道的边界

1. **支付通道未在生产开放**。订单、支付、退款接口在生产环境返回「支付未开放」，
   付费课程引导到企业咨询通道。具体边界见 [`payments-and-orders.md`](./payments-and-orders.md)。
2. **Go API 已冻结**。`apps/api-go` 是停在 Phase 3 的迁移参考实现，不接生产流量；
   生产 API 是 `apps/api`。已知漂移见 [`apps/api-go/README.md`](../../apps/api-go/README.md)。

## 维护规则

- 功能域新增或规则变更，同步更新对应文档；代码与文档不一致时，以代码为准并当场修文档。
- 文档里的接口表以 controller 为准，规则表以 service 与 Prisma schema 为准。
- 新增文档请套用 [`docs/features/README.md`](./README.md) 的模板（9 个固定章节）。
- 改完文档跑一次链接体检：`node scripts/check-doc-links.mjs`。
