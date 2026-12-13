# 贡献指南

OpenGravity 仓库公开可读，采用专有许可证。贡献流程面向内部开发者与受邀协作者。

## 工作流

1. 先建 Issue，说明用户问题和预期行为。
2. 从 `main` 切短生命周期分支，命名 `feature/<scope>` 或 `fix/<scope>`。
3. 改代码同时补测试和文档；非平凡逻辑至少留一个可运行的检查。
   - 当用户路径、界面入口或业务规则发生变化时，同步更新 [`docs/features/`](./docs/features/README.md) 对应规格与 [`docs/user-journeys/`](./docs/user-journeys/README.md) 中的步骤及「断点与缺口」表（已修复的断点请移除并在 `CHANGELOG.md` 记一笔）。
4. 提 PR 前确认 `pnpm test`、受影响包的单测与 `pnpm docs:check` 通过。
5. 维护者合并。

## 代码归属

本仓库代码按 SecondPlanet 专有许可证发布，不授予任何开源授权。外部贡献需先签署 CLA；未经书面许可，不把代码重新授权到第三方许可证。

## 不接受的内容

- 真实账号、Token、API key、客户数据、模型 prompt；
- 客户名称、个人数据；
- 只隐藏 UI、但仍把私有代码打进产物的功能开关；
- 让基础安全或数据完整性弱于合理生产要求的修改。

## 合并前自检

```bash
pnpm test              # 仓库级门禁（含 deploy 冒烟测试）
pnpm docs:check        # 文档相对链接与锚点严格体检（node scripts/check-doc-links.mjs --strict）
bash scripts/scan.sh   # 密钥与依赖协议扫描（需要 node_modules）
```

## 自动合并

给 PR 打上 `automerge` 标签后，`.github/workflows/auto-merge.yml` 会在该 PR 提交上的所有工作流（CI、Go API）全部转绿时，自动用 merge commit 合并。没有这个标签的 PR 不会被自动合并。
