# 云谱

云谱是一套面向微信小程序的私有家谱交互原型。可以从一位家人开始建谱，查阅七代百人家谱，模拟邀请亲友、共同修谱和整理家族记忆。

![建谱、世系图与家族记忆](prototype/round-preview.png)

## 本地体验

下载仓库并解压后，用浏览器打开任一独立 HTML。三个入口都已内嵌脚本、样式和演示素材。

| 文件 | 体验内容 |
| --- | --- |
| [云谱-交互原型.html](云谱-交互原型.html) | 创建私有家谱，填写本人和亲属的姓名、称呼或别名，按谱号区分同名人物 |
| [云谱-七代百人家谱.html](云谱-七代百人家谱.html) | 切换直系分支与全谱，折叠旁支，缩放并点选人物查看亲属路径 |
| [云谱-风格对比.html](云谱-风格对比.html) | 体验暖宣纸、青山黛、宋韵雅白、朱砂鎏金和水墨玄青 |

**请仅使用虚构资料。** 示例人物、照片和关系均用于演示。浏览器允许时，练习谱保存在本机，选择的照片刷新后清空。可以在「我的 → 重置体验」清除练习记录。身份、审批和授权仅用于模拟，没有接入微信登录、云存储或多人实时同步。请勿向公共仓库、议题或截图提交真实家谱、个人照片和访问凭据。

## 开发和验证

源文件位于 [prototype](prototype/)。可直接打开 [源码入口](prototype/index.html) 调试，用 Node.js 在仓库根目录执行以下命令。

```sh
node --test prototype/records.test.js prototype/kinship.test.js prototype/branches.test.js prototype/tree-layout.test.js prototype/preferences.test.js
node prototype/build.js
```

第二条命令会重新生成根目录下的三个独立文件。已安装 Chrome 且 Node 可以加载 Playwright 时，运行 `node prototype/verify-journey.js` 验证主要操作流程。

详见[操作说明](prototype/README.md)、[当前产品方案 v3](docs/族谱小程序方案-v3.md)、[基础验收用例](docs/族谱小程序-首版验收用例.md)与[补充用例](docs/族谱小程序-v3补充验收用例.md)。旧方案和评审记录保留作历史对照。
