# 云谱 · 微信小程序交互原型

[打开主原型](../云谱-交互原型.html) · [七代百人谱](../云谱-七代百人家谱.html) · [五套主题](../云谱-风格对比.html) · [v3 方案](../docs/族谱小程序方案-v3.md)

[查看本轮三屏预览](./round-preview.png) · [新建谱的局部图](./new-tree.png) · [同一份完整家谱](./new-map.png) · [核对建议](./revision.png)

推荐先打开主原型。首次进入是[欢迎页](./start.png)，可从零创建家谱，或通过「受邀加入」模拟申请加入沈氏家谱。如果想先看现成效果，点「浏览林氏示例」打开[家谱首页](./home.png)，也可直接进入七代百人谱。进入家谱后，点页顶谱名切换家谱，点右上角圆形「结束体验」按钮可回到欢迎页。

**仅使用虚构资料体验。** 浏览器允许本地存储时，主原型刷新后自动回到上次使用的家谱。空谱、人物、连线、草稿、建议和模拟申请均可续用。新选的照片仅在本次页面中预览。要重新开始，可在「我的 → 重置体验」确认清除练习数据和主题偏好。不同 HTML 入口的练习数据各自保存。此浏览器原型没有接入微信登录、消息发送、云存储、真实内容检查或跨设备同步。

## 从第一位家人开始

1. 点「创建我的家谱」，取一个谱名。可以保存空谱，也可立即选择「从我开始」或「从一位家人开始」。建谱人自动担任管理员，第一人决定起始视图，「我」是每位成员自己的定位书签。
2. 可以为本人及[在世家人](./living-form.png)填写姓名或称呼、别名。「从我开始」同时设置「我」书签。两项都留空才显示系统代号，之后从[人物资料](./living-profile.png)编辑补录。更多资料可填写出生年月、支系和简介，在世家人的出生年月默认仅管理员与修谱人可见。已故成年人可另填去世年。状态待考保留代号，未成年或无法确认成年暂不建档。
3. 从自己的卡片添加一位家长，再点这位家长换中心，继续添加上一代。可按姓名、别名、支系或谱号查找已有人物，核对支系、家长和关系方向后再确认。只录入亲子关系不会自动登记配偶。重名提示允许保留两人。暂不确定关系时，可以到「名录 → 新增人物」独立建卡。
4. 首页点周围亲属换中心，点中心人物看资料。子女较多时可左右翻组，或点剩余人数查看列表。名录与亲属列表每批加载 20 条。人物资料中可用「管理亲属关系」更换或解除一条关系，其他人物和连线保留。

## 用同一份谱体验多人修谱

打开[我的页面](./my-settings.png)。林氏示例的「切换身份」提供小林（管理员）、林建华（修谱人）和小夏（普通成员），便于用一台设备核对三种角色看到的内容。各身份共用本谱人物和关系，分别保留书签、查看位置和个人主题。新建谱起初只有自己，可先邀请一位家人。

| 想体验的操作 | 操作路径与预期结果 |
| --- | --- |
| 邀请与入谱 | 管理员点「我的 → 邀请家人 → 生成邀请卡 → 模拟家人打开邀请 → 申请加入」。回管理员视角核对申请，批准后对方成为普通成员。也能拒绝申请、撤回邀请或模拟过期。 |
| 提交纠错 | 切换为普通成员，打开人物资料，点「提交纠错建议」。选「资料有误」或「亲属接错」，填写建议值和核对依据。提交后原谱保持原样。 |
| 核实建议 | 切换为修谱人或管理员，打开「我的 → 修谱建议 → 核对与处理」。比较原记录与建议值，确认采纳或说明驳回原因。如果原记录有变化，先重新核对。提交人可在「我的 → 我的建议」查看回执。 |
| 分工与交接 | 管理员在「成员管理」中设置修谱人或移除成员。进入「家谱设置」可改名、发起交接，继任者确认后才完成转让。普通成员和修谱人可退出本谱。 |
| 资料管理 | 「我的 → 隐私与资料管理」可演示提交申请。成员退出、申请处理个人资料、管理员解散自建家谱分别操作。 |

## 家族记忆

从首页世系图下方或「我的」进入[家族记忆](./memories.png)。用「家训」查看原文和含义，「字辈」查看字序、适用支系与起始世次，「大事记」按年份阅读，年代待考的记录单独列出。可在当前栏目搜索。

- 修谱人或管理员点「记一段」，选择类别并保存草稿。点「草稿」可继续编辑。尚未保存时点遮罩或关闭按钮，可选「继续编辑」或「放弃修改」。
- 打开草稿点「提交检查」，可模拟通过、未通过或超时。未通过和超时的草稿仍可修改或重试。检查通过后由管理员确认展示。编辑已通过的草稿需要重新检查。
- 修订已展示文章时，家人可继续阅读原版，直到管理员确认新版。撤下内容后普通成员在首页和搜索中都看不到原文。阅读页提供「纠正或举报」，管理员可在家族记忆页查看反馈。

## 个人照片

在林氏示例点中心人物林建国，打开资料后点「照片」查看九宫格。资料页横排最多显示 4 张。点缩略图看大图，手机可左右滑动，桌面支持方向键和 Esc。有编辑权时可设为头像或确认删除。

- 点「＋ 上传」选择来源、照片及头像的可见范围并确认展示依据和出镜人授权。仅使用虚构素材，状态待考的人物暂不展示照片。每人最多 9 张，单张不超过 8 MB，支持 JPEG、PNG、WebP。
- 选择本地图片后，可模拟检查通过或超时。超时期间不展示，可重试或取消。「个人照片 → 撤回照片授权」会清除该人物照片和头像，保留人物及关系。首版仅有个人照片栏，家族相册留待后续。

## 七代百人示例

[直接打开陆氏完整家谱](../云谱-七代百人家谱.html) · [默认直系分支](./lu-mine.png) · [查看全貌](./lu-overview.png) · [折叠两支](./lu-branch.png) · [定位到我](./lu-detail.png)

陆氏家谱是虚构的七代、三支、100 人样本，含 42 对配偶。第一世起各代分别有 2、6、12、18、22、24、16 人。已设置陆知远为「我」，打开默认展示七代 14 人，点「全部家谱」查看 100 人。原型和对比页中也可点首页谱名，选择「陆氏家谱」后点「完整家谱」。源码入口可用 `index.html?demo=lu`。

全图用竖排名签，点姓名查看与我的关系。比例低于 10% 时，先点姓名放大定位，再点一次查关系。点缩放百分比可切到 100%。「定位我」跳到第六世陆知远，搜索谱号 001 和 100 可以在第一世与第七世间来回定位。「全图」恢复完整视野。人物使用姓氏头像，未预置个人照片。

### 首版关系路径高亮

- 点第四世陆承琳查看[外祖母和两步关系路径](./lu-trace.png)。退出高亮后切到「全部家谱」，点最右下方的陆安宇，查看[跨分支的 11 步路径](./lu-trace-long.png)或[朱砂鎏金效果](./lu-gold-trace.png)。
- 点家人后直接在图上高亮沿途人物和连线，其他家人和连线淡化。点其他人切换目标，拖动或缩放后点「看全路径」重新适配。「退出高亮」或返回恢复原来的分支、位置和缩放。
- 「关系详情」打开[逐步列表](./lu-long.png)，点任意一行退出高亮并定位到对应人物，自动展开所需分支。关闭列表会留在高亮视图。
- 在林氏完整家谱切到「全部家谱」，点林知行查看[堂兄弟和共同祖先](./lin-kin.png)。起点始终是本谱的「我」。点击「查看资料」可进入目标人物的资料页。
- 原型沿已录入的亲子和配偶关系展示一条最短路径，同长时优先经过较少配偶关系的路径。长幼不明时不细分兄弟排行，较远的亲属用概称。未设「我」时可去名录设置。记录未连通时保留资料入口。

### 首版分支折叠与展开

- 点「只看我这支」可[查看陆知远的七代直系分支](./lu-mine.png)。保留本人、父母两侧已录入的祖先、本人配偶、后代和后代的配偶，共 14 人。叔伯、兄弟姐妹等旁支暂时隐藏。未设置「我」时，先从名录进入本人的资料页设置。
- 在全谱上点第二代陆文博下方的「−」，[收起该支下方的 31 人](./lu-fold.png)。再收起陆文涛下方的 26 人，画面剩 43 人。点「＋」可逐支恢复。缩小时只显示主分支的折叠按钮和已收起分支的展开按钮，放大后可操作更细的分支。
- [分支管理](./lu-manager.png)可按姓名、别名或谱号搜索分支起点。收起上层再展开，保留下层原有的折叠状态。用「找人」或「定位我」定位到已隐藏成员时，会展开必要的分支。找的人在直系分支之外时会退出直系视图。
- 「居中」只调整当前范围的缩放位置。「全部家谱」切换查看范围，「展开全部」清空本次折叠。查看资料后返回保留范围和位置。退出再进入时，按本谱有效的「我」书签默认看直系分支，未设置或书签失效时默认看全部家谱。折叠不影响资料和其他成员。

## 完整家谱

打开[交互原型](../云谱-交互原型.html)，点击谱名下方的「完整家谱」。[查看全图截图](./full-tree.png)

- 林氏示例谱共 12 人，已设置「我」，默认[显示 7 人](./lin-mine.png)。周氏示例未设置「我」，默认看全部家谱。单指或鼠标拖动，双指或滚轮缩放。下方也可用「−」「＋」调节比例，点「全图」或「居中」适配当前范围。
- 完整家谱人物卡在世次旁用小字注明男或女。缩成名签时，男偏冷、女偏暖，图例同步换色。选中高亮配双边框，未注明性别时保留中性底色。首页局部图沿用亲属称呼。[并排查看五套名签](./lu-themes.png) · [朱砂鎏金百人图](./lu-gold.png)
- 「定位我」以本谱私人书签为中心，未设置时隐藏。「找人」按姓名、别名或谱号定位，重名时可核对世次、谱号和已录入的支系、家长。点「更多」可核对当前选中人物的名字并查看其资料。查看资料后返回保留图谱位置。退出完整家谱后恢复首页原来的中心人物和图或列表模式。
- 画布获得键盘焦点后，方向键平移，+ 和 - 缩放，0 显示全图。普通连线表示亲子关系，带菱形的线表示配偶。人物按已录入关系排布，未连线的独立人物也会展示。复杂支系可能出现交叉线，可点人物核对亲属。

## 首版主题换肤

打开[独立版 HTML](../云谱-交互原型.html)或[源码版入口](./index.html)。在「我的 → 主题换肤」或右上角「更多 → 主题换肤」中选择。电脑端也可直接点击左侧「主题换肤」。[查看设置页](./appearance.png)

- 个人主题点选即生效，勾选表示当前设置，返回后保留。默认跟随家族，初始为暖宣纸。固定选择后不随家族默认变更，点「跟随家族」立即恢复跟随。设置按家谱独立。
- 林氏家谱模拟管理员身份。在[家族默认](./family-appearance.png)中勾选表示当前默认，试选其他主题会显示「预览中」。仅点「设为家族默认」后才影响跟随者。取消、返回或切换页签均放弃预览。普通成员和修谱人均只看到个人设置，可在周氏家谱体验普通成员视图。
- 在同一份家谱中，先用普通成员固定主题，再切换成管理员修改家族默认。切回该成员时仍显示固定主题，点「跟随家族」会立即换成新默认。浏览器允许本地存储时，个人主题按家谱和模拟账号保存。

## 五套主题对比

打开[离线风格对比版](../云谱-风格对比.html)或[对比页源码入口](./compare.html)。电脑端右侧面板和手机端左上角下拉框仅作临时预览。选择「五版总览」可点选首页缩略图，选择「恢复我的设置」返回已保存主题。地址末尾可加 `?theme=paper`，可选值依次为 paper 暖宣纸、jade 青山黛、song 宋韵雅白、gold 朱砂鎏金和 night 水墨玄青。

## 返回初始图

在林氏家谱点「回到我」，世系图会从林建国切到林知远。再点同一位置的「返回初始图」即可回到林建国。定位到其他家人时，「返回初始图」在图表标题旁。左上角箭头可逐步退回，并恢复当时的图或列表。返回初始图仅清空本次看谱的返回记录，保留人物、照片、书签和主题。

## 源码、打包与验收

独立版可单独复制，无需登录或安装依赖。源码版可打开 [index.html](./index.html)，在主原型或源码版地址末尾加 `?demo=lin` 强制进入林氏示例，或加 `?demo=lu` 直接查看陆氏完整家谱。源码版需保留同目录的脚本、样式、人物图、水墨图和[三联插画](./landscapes.png)。对比页另需[五版总览](./compare.png)。[旧版桌面首页](./preview.png)和[旧版个人资料](./profile.png)供历史对照。

在项目根目录执行以下命令。第一条检查关系维护、称谓与路径、分支、图谱布局、主题规则和隔离。第二条使用本地素材重新生成三个独立 HTML。

```sh
node --test prototype/records.test.js prototype/kinship.test.js prototype/branches.test.js prototype/tree-layout.test.js prototype/preferences.test.js
node prototype/build.js
```

已安装 Chrome 且 Node 可加载 Playwright 时，在打包后运行 `node prototype/verify-journey.js`。脚本在独立浏览器上下文里验证从零建谱、邀请与纠错、返回对象和 300 人宽谱，不读取日常浏览器资料。

手工回归可对照[首版验收用例](../docs/族谱小程序-首版验收用例.md)和 [v3 补充用例](../docs/族谱小程序-v3补充验收用例.md)。真实账号权限、并发、云端检查与微信真机性能仍需独立验证。

## 素材记录

采用内置 ImageGen 生成虚构人物与插画。三张原图均包含在此目录中。

### [people.png](./people.png)

Create a borderless photographic contact sheet, SQUARE total image, exactly FOUR equal columns by FOUR equal rows, perfectly aligned 4x4 grid of SIXTEEN square photos. Each tile occupies exactly 25 percent width and height, edge to edge. All people are fictional Chinese adults, authentic contemporary China, candid natural light, warm elegant colours, high quality lifestyle photography. First 12 tiles are distinct personal profile portraits, one centered head and shoulders with full head in center of each square, warmly smiling, natural features with soft individually varied outdoor leafy green or beige background. Row 1 left to right: 78 year old silver-haired Chinese grandfather dark blue jacket; 75 year old Chinese grandmother gray hair red sweater; 54 year old Chinese father with black hair glasses navy collared shirt; 52 year old Chinese mother short wavy hair cream blouse. Row 2: 29yo clean shaven Chinese man white shirt short black hair; 25yo young adult woman long hair green dress; 51yo uncle in brown shirt; 48yo aunt floral blouse. Row 3: 80yo man gray beard; 78yo woman glasses; 32yo man blue jacket; 27yo woman bob haircut. Row 4 has FOUR beautiful candid family snapshots from the man with glasses from row one, for his photo diary: this same middle aged man hiking by a mountain lake; the man in navy shirt sharing tea with his wife; sunny white walled Anhui village by a lake; this man enjoying garden with elderly father. NO lines, no borders, no gaps, NO writing or numbers. Straight precise 4 x 4 tiled collage.

### [land.png](./land.png)

A beautiful traditional Chinese water-and-ink wash painting as a wide landscape panorama on warm ivory rice paper. Aspect ratio 2.5:1 wide. Classic Anhui Huizhou houses with crisp white plaster walls dark scalloped horsehead gables and grey tile roofs gathered tightly at the right side, one large elegant crooked old pine tree rising above roofs on far right edge, a few vermilion lanterns. A very small warm brick-red Chinese sun, distant flock of four tiny swallows. Mist-shrouded mountain ridges progressively fading to pale sage and grey ink receding into mist in the center, still water and shore at base, tiny boat. Layered colors desaturated warm pine green, celadon, pale ochre foliage and small spots rusty red maple. Detailed fine brushwork and ink wash texture, poetic and serene modern premium Chinese stationery. Balance detailed right and empty left. All buildings are on right half, left half very pale negative space of light mist with faint silhouettes of mountains. Top third mostly blank creamy sky. Full bleed artwork, no text, no characters, no calligraphy, no seals, no border, no mockup.


### [landscapes.png](./landscapes.png)

内置 ImageGen 生成的三联背景图。对比版通过 CSS 定位分别使用松鹤、金线宗祠与月色楼阁三个区域。

Generate a unified premium Chinese landscape art atlas for mobile app headers. The output is ONE slightly portrait oriented triptych (target width 1440, height 1800). Exactly three horizontal rectangular panoramic illustrations STACKED VERTICALLY of strictly EQUAL HEIGHT, each banner 2.4:1, from x 0 to 100%, the first from y 0 to 33.33%, second from 33.33% to 66.67%, third from 66.67% to 100%. Straight edge-to-edge divisions, no gutters, no frames, no paper margins. The three paintings should look like art for luxury Chinese fine stationery: restrained, exquisitely detailed, atmospheric, not vector clipart. On EVERY panel put the detailed focal subject in the RIGHT THIRD, around 76% across and 55% down the local panel, NOT in the center. In every panel keep the left half very empty and nearly flat in the panel's own base color, leaving room for later typography. NO writing anywhere, no seals, no numbers, no letters, no symbols or UI, just landscapes.
TOP THIRD: Song dynasty minimalist ink painting with pale milky WHITE background. Monochrome ink wash with the finest delicate Chinese brushwork. In the right third, one gracefully windswept, finely drawn pine on a craggy overhang near the right edge. Two small graceful flying white cranes with black wing tips and a tiny vermilion disc sun nearby. Delicate pale silver mist mountains and poetic white negative space. Predominantly pure soft white paper.
MIDDLE THIRD: entirely deep rich red cinnabar silk background. Delicate lustrous GOLD FOIL LINE DRAWING of traditional Chinese ancestral temple roofs with layered sweeping tiled eaves on the right, wisps of long elegant thin curling auspicious golden clouds, subtle fine-lined mountains and a few gold sparks, warm dark red tone on tone. A premium traditional Chinese red and gold invitation. Red and fine gold only. No cream or white. Preserve bare red negative space across the left half.
BOTTOM THIRD: ultra atmospheric dusky dark blue ink-and-watercolor night mountain riverscape in midnight indigo, inky navy, muted petrol and glowing moonlight ice blue. A luminous small full moon to the right of center over receding misty mountain ridges framing a pagoda with tiny lit windows on a rocky island with pines on the right, reflection on water. Left half very dark low contrast midnight navy haze. Keep the sky and overall painting deep dark blue. No black bars. All three panels strictly equal in height.
