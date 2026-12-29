# 云谱

云谱是一款正在开发的私有家谱微信小程序。仓库保留原生小程序、可在浏览器体验的交互原型和 [v3 产品方案](docs/族谱小程序方案-v3.md)。各阶段的实现范围和验收步骤见[开发进度](docs/开发进度.md)。

## 运行微信小程序

建议使用 Node.js 24，与后端开发环境保持一致。在仓库根目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run prepare:wx
```

用微信开发者工具导入**仓库根目录**，由 `project.config.json` 指向 [miniprogram](miniprogram/)。仓库默认使用游客 AppID，本机可通过 `project.private.config.json` 配置自己的 AppID。生成脚本会按需打包 TDesign 组件及本地插图。无需再点「构建 npm」。拉取更新后可运行 `npm run check` 重新生成资源并执行类型检查、小程序测试、原型回归测试和 WXML、WXSS 离线编译。

默认使用本机练习谱。欢迎页和「我的」提供微信登录入口，可在配置好的环境切换到在线家谱。两套数据隔离，退出不会上传练习谱，清除本机缓存会丢失练习记录。开发阶段请仅用虚构资料。

在线协作从「我的 → 邀请家人」开始。受邀人通过卡片或欢迎页的「受邀加入」申请，待管理员审批。进入人物资料页可提交纠错建议，从「我的 → 协作修谱」核对建议、调整权限或交接管理权。详见[第五阶段走查](docs/开发进度.md)。

[自建后端指南](docs/自建后端接入.md)包含 Node.js 24、Fastify 5、PostgreSQL 16 和 Ubuntu 22.04 的部署、微信登录配置及无域名联调步骤。「后端连接检查」只验证服务和数据库，不使用登录凭证。

在完成根目录依赖安装后运行 `npm run server:install`，再运行 `npm run check:all`。已安装 PostgreSQL 16 命令行工具时，可直接运行 `npm run test:phase5` 完成上述检查及实库、备份恢复、跨端联调测试。自动化测试在本机创建临时库，模拟微信平台响应，不依赖真实微信凭据。

可以从「创建我的家谱」开始录入，或点「体验七代百人谱 → 完整家谱 → 全部家谱」查看虚构的陆氏家谱。已有家谱时，在「我的 → 切换或创建家谱」返回欢迎页。

## 浏览器原型

![建谱、世系图与家族记忆](prototype/round-preview.png)

下载仓库并解压后，用浏览器打开任一独立 HTML。三个入口都已内嵌脚本、样式和演示素材。

| 文件 | 体验内容 |
| --- | --- |
| [云谱-交互原型.html](云谱-交互原型.html) | 创建私有家谱，填写本人和亲属的姓名、称呼或别名，按谱号区分同名人物 |
| [云谱-七代百人家谱.html](云谱-七代百人家谱.html) | 切换直系分支与全谱，折叠旁支，缩放并点选人物查看亲属路径 |
| [云谱-风格对比.html](云谱-风格对比.html) | 体验暖宣纸、青山黛、宋韵雅白、朱砂鎏金和水墨玄青 |

**请仅使用虚构资料。** 示例人物、照片和关系均用于演示。浏览器允许时，练习谱保存在本机，选择的照片刷新后清空。可以在「我的 → 重置体验」清除练习记录。身份、审批和授权仅用于模拟，没有接入微信登录、云存储或多人实时同步。请勿向公共仓库、议题或截图提交真实家谱、个人照片和访问凭据。

## 更新浏览器原型

源文件位于 [prototype](prototype/)。可直接打开 [源码入口](prototype/index.html) 调试，用 Node.js 在仓库根目录执行以下命令。

```sh
node --test prototype/records.test.js prototype/kinship.test.js prototype/branches.test.js prototype/tree-layout.test.js prototype/preferences.test.js
node prototype/build.js
```

第二条命令会重新生成根目录下的三个独立文件。已安装 Chrome 且 Node 可以加载 Playwright 时，运行 `node prototype/verify-journey.js` 验证主要操作流程。

详见[操作说明](prototype/README.md)、[当前产品方案 v3](docs/族谱小程序方案-v3.md)、[基础验收用例](docs/族谱小程序-首版验收用例.md)与[补充用例](docs/族谱小程序-v3补充验收用例.md)。旧方案和评审记录保留作历史对照。
