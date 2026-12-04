# Game of Chance · Impossible Predictor

通过事件 seed 预测 Impossible 结果的油猴面板。

当前脚本 **v1.2.1** 适配游戏 **v0.31.6**（`index-e-AVHZ57.js`）和 **v0.31.2**（`index-D3Hxht5Z.js`），预测也兼容 v0.31.0 和 v0.31.1。支持 Fossil Dig 来源、卡牌加成和转盘，完整收藏为 215 张卡。更早的游戏构建使用不同卡池，默认触发版本核对提示。[v0.31.2 核对记录](docs/v0.31.2-verification.md) · [v0.31.0 规则变化](docs/v0.31.0-adaptation.md)

**安装脚本**：如果你已安装Tampermonkey，可以通过[最新发布版](https://github.com/CL4R3T/goc-imp-hacked/releases/latest/download/goc-impossible-predictor.user.js)直接安装。

首次打开游戏主界面时，右下角就会显示 **Imp 预测** 按钮，点击即可展开预测面板。进入 Impossible 事件时面板会自动展开，关闭面板后按钮会再次显示。

「预测」页显示失败轮次、最终等级、各小游戏的 Mega 和卡牌，以及目标币种所需关闭的最少扇区组合。

### 按策略处理 Waiting Room

首次安装默认为手动。在「预测」页顶部切换「决策模式」。自动执行限 v0.31.2 和 v0.31.6 的实时游戏状态，通过游戏自身动作完成开局、小游戏、开卡、可选转盘和领取。

- **默认模式**可以选择 Imp，下面直接显示该只的完整预测。
- **亲自决定**可以选择待开的 Imp，展示该只的至多五个结算方案，下方「预测详情」同步显示同一只。执行所选方案并领完后，可以选择下一只。
- **帮我决定**显示按概率从稀有到常见排列的待开清单。清单默认全选，可按来源、事件内容或概率取消勾选。概率以 `1/n` 显示。点「开始自动处理」后，仅依次开启当时勾选的 Imp。

「亲自决定」和「帮我决定」下方的「开启日志」会保留本次打开页面期间的领取结果，最新记录在上方。

- **结算**可选折算价值（Mega 加上每张新卡的价值，默认 100）、新卡优先或 Mega 数优先。相同新卡和无新卡结果分别只保留 Mega 最多的一个。每次领取后按新收藏和解锁状态重算。
- **转盘**可指定目标币种，按「Mega × 币种权重 − 最少 Token × 单 Token 成本」决定，或选择「不进行转盘」直接领取原币种。加权模式同分直接领取。实际开卡后检查余额，低于保留下限时直接领取，等于下限可免费转盘；指定目标不可达或超出可花余额时按原币种领取。
- **设置**自动保存在当前浏览器、当前游戏站点的本地存储中。刷新后恢复策略，批次需要重新启动。可随时停止并手动接手当前 Imp。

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
| `npm run verify:game` | 默认从 `artifacts/index-e-AVHZ57.js` 提取规则，对照验证 1,000 个种子。也可传入已核对的 v0.31.0 或 v0.31.1 主包，需安装开发依赖 |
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
