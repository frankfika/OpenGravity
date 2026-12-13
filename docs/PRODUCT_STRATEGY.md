# OpenGravity 产品与仓库策略

## 仓库角色

| 仓库 | 可见性 | 许可证 | 职责 |
| --- | --- | --- | --- |
| `frankfika/OpenGravity` | Public | Proprietary | OpenGravity 平台全量代码：产品、开发、CI、镜像与 Release |
| `SecondPlanet/website` | Private | Proprietary | 官方网站与 Demo；当前仅保留仓库边界，暂不开发 |

单仓单产品：不再区分 Community / Enterprise 发行版。

## 为什么是单仓

- 一套代码、一条 CI、一份数据库 schema、一套镜像，没有跨仓同步成本。
- 过去的公开 AGPL 社区版（`SecondPlanet/community`，v1.10.0 技术预览）历史已合并进本仓库，原仓库已归档，不再单独发布。
- Git branch 只用于开发和发布，不作为许可证或访问控制边界。

## 协作模型

- `main` 是唯一长期分支；发布走不可变 tag `vX.Y.Z`。
- 功能分支 `feature/<scope>` / `fix/<scope>` 短生命周期，PR 合并回 `main`。
- 缺陷修复直接落本仓库；涉及对外披露的漏洞走 [SECURITY.md](../SECURITY.md) 的私下披露流程。

## 版本与发布

- 版本号单线递进（当前 `v1.11.0`），命名 `vMAJOR.MINOR.PATCH`。
- 发布前门禁：`pnpm test`、`bash scripts/scan.sh`（密钥 + 依赖协议扫描）、镜像与迁移校验。
- 数据库迁移、容器镜像和 SBOM 随同一 release 发布。

## 许可证边界

- 本仓库代码为 SecondPlanet 专有授权，不授予任何开源许可。
- 依赖只允许宽松协议（白名单见 `scripts/scan-license-allow.txt`）；copyleft 协议（GPL/LGPL/AGPL/CDDL/EPL）会要求衍生产品同协议发布，因此不允许。
- SecondPlanet / 第二星球商标不随源码许可证授权，见 [TRADEMARKS.md](../TRADEMARKS.md)。
