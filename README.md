# Game of Chance · Impossible Predictor

通过事件 seed 预测 Impossible 结果的油猴面板。

当前脚本 **v1.1.2** 适配游戏 **v0.31.2**（`index-D3Hxht5Z.js`），同时兼容 v0.31.0 和 v0.31.1。支持 Fossil Dig 来源、卡牌加成和转盘，完整收藏为 215 张卡。更早的游戏构建使用不同卡池，默认触发版本核对提示。[v0.31.2 核对记录](docs/v0.31.2-verification.md) · [v0.31.0 规则变化](docs/v0.31.0-adaptation.md)

**安装脚本**：如果你已安装Tampermonkey，可以通过[最新发布版](https://github.com/CL4R3T/goc-imp-hacked/releases/latest/download/goc-impossible-predictor.user.js)直接安装。

首次打开游戏主界面时，右下角就会显示 **Imp 预测** 按钮，点击即可展开预测面板。进入 Impossible 事件时面板会自动展开，关闭面板后按钮会再次显示。

面板显示失败轮次、最终等级、来源及转盘结果；每个小游戏的最高 Mega 和结算方式；所有可获得的新卡及其加成模式、加成大小、对应最高 Mega 和结算方式；目标币种所需关闭的最少扇区组合。只读取和计算，不自动执行游戏操作或修改存档。

## 目录结构

```text
.github/   main 分支自动构建与发布
src/       预测逻辑、规则和面板源码
scripts/   构建和 CLI 入口
tests/     规则、预测及浏览器测试
examples/  CLI 示例输入
docs/      使用说明、机制解析和预览
```

安装用的油猴脚本自包含，无外部依赖。本地运行构建后生成到 `dist/`，该目录不纳入版本管理。

`main` 每次推送后，GitHub Actions 自动构建并运行规则、预测测试。测试通过后，仅当 `package.json` 中的版本尚未发布时创建 Release，标签和标题均为 `v版本号`（例如 `v1.0.3`），commit SHA 保留在发布说明中。已发布的版本会跳过发布，不覆盖原有附件；发布更新前需要递增 `package.json` 的版本号，油猴脚本的 `@version` 由构建自动同步。最新下载入口随新版本更新，也可在 Actions 中选择 `main` 手动运行相同流程。

## 开发与验证

需要 Node.js 20 或以上版本。构建、预测 CLI 和 `npm test` 只使用 Node.js；自动核对及浏览器测试需要安装开发依赖：

```sh
npm install
```

仅运行浏览器测试时，还需安装测试浏览器：

```sh
npx playwright install chromium
```

| 命令 | 用途 |
| --- | --- |
| `npm run build` | 合并规则、预测器、摘要和面板，生成油猴脚本 |
| `npm test` | 验证规则、预测结果、摘要及转盘最少关闭组合 |
| `npm run test:browser` | 验证面板交互、状态更新和只读行为 |
| `npm run check` | 构建并运行全部测试 |
| `npm run verify:game` | 默认从 `artifacts/index-D3Hxht5Z.js` 提取规则，对照验证 1,000 个种子。也可传入已核对的 v0.31.0 或 v0.31.1 主包，需安装开发依赖 |
| `npm run audit:game -- "新版主包路径"` | 自动匹配新版规则、依赖、调用及可识别写入路径，生成分项报告；无需维护新版变量名，需安装开发依赖 |
| `npm run test:audit` | 验证自动匹配、变化拦截、未知输入和报告；不需要浏览器 |

新版文件可直接用 `npm run audit:game -- "D:\Downloads\index-new.js"` 核对。[自动核对使用说明](docs/game-build-audit.md)包含报告解读和退出码。该工具只检查本地主包，不执行游戏或修改兼容白名单；独立页面分块和真实状态接入仍需另行确认。

CLI 示例：

```sh
npm run predict -- examples/event.json artifacts/prediction-example-result.json
```

版本号以 `package.json` 为准。`src/rules/` 直接维护预测所需的精简规则；面板和 CLI 共用同一份规则。构建仅适配模块引用、合并文件并注入版本号。浏览器测试的报告与截图、CLI 指定的输出可放入 `artifacts/`，该目录不纳入版本管理。

浏览器测试可通过 `PLAYWRIGHT_MODULE_PATH` 和 `BROWSER_EXECUTABLE_PATH` 分别指定 Playwright 和浏览器路径；也会尝试使用本机随附运行库。

## 文档

- [面板安装和使用](docs/userscript.md)
- [Impossible 机制解析](docs/game-mechanics.md)
- [已知 seed 的预测原理](docs/seed-prediction.md)
- [游戏主包规则自动核对](docs/game-build-audit.md)

游戏版本与内置规则版本不一致时，脚本默认停止预测并提示核对。使用构造数据进行了验证，尚未在用户真实游戏存档上实测。
