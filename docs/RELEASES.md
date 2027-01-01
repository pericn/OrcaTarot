# 发布记录

当前还没有由本仓库核验过的线上发布。原线上地址来自交接文档，不能据此推断内容版本。

Workbuddy 从已合并且检查通过的 commit 构建到新的暂存目录：

```sh
SOURCE_COMMIT=<merged-commit> python3 src/build.py --output /workspace/jinglingxia-staging
cd /workspace/jinglingxia-staging
shasum -a 256 -c SHA256SUMS
```

发布整个构建目录中的 index.html、css/、js/、assets/ 以及版本清单。先上传全部新哈希素材，再切换 HTML/CSS/JS，或使用托管的原子目录发布；不要先删除旧哈希素材，以免旧页面请求失败。

发布后从线上下载 index.html 及 manifest.json 中每个静态资源，逐项核对 SHA-256。commit 标识与发布日志不能替代实际核对。

每次发布或回滚新增一行，不覆盖旧行：

| 发布日期与时区 | 源码 commit | index.html SHA-256 | manifest.json SHA-256 | 线上地址 | 发布包/Release | 验证结果 |
|---|---|---|---|---|---|---|
| 2026-12-22 23:20 CST | b3481b6567e1116496547152c659de64317632c8 | b7d2bbfd88c958345842f8c2bdce8fdb2173b82aa7a6392f2d5c4de8b7eb4ca6 | 3b2fd0e80e587688cd90e511d463e52059110ee8ddd6dfaea725233fe34a832d | https://orca-tarot.app.workbuddy.host/?sharecode=KGGZNECAO2 | v0.18.0-c5389c7 | 入口字节一致、SOURCE_COMMIT 一致、缓存头 no-cache, must-revalidate、二维码指向新地址 |
| 2026-12-22 23:40 CST | 89cc0d3d18ee327cde5713128b9e480a3e7fb020 | 64cf9226ce0e8d037d455765b06d81de95895e34d8d396b1b206b97058b35295 | dd43585e69a60daad3f0b9b19e257fc17c63eae4ceadf3303428f9c3124535e7 | https://orca-tarot.app.workbuddy.host/?sharecode=KGGZNECAO2 | v0.18.0-c5389c7 | 新增历史导出/导入；入口与 SOURCE_COMMIT 一致；浏览器验收 30 项全通过 |
| 2026-12-23 01:02 CST | a3833bf37116a3cb8cb2bf265d47f886a41d8ca2 | c54ce1df8d9909887377d707ee33cccfac245a275d36a33dc0037c363c34d543 | 0aedb69be73a3fa9da277a2ab5a7c5d2d44f150737224a5aa3966af0f76d0d98 | https://orca-tarot.app.workbuddy.host/?sharecode=KGGZNECAO2 | v0.18.0-c5389c7 | 统一 web font、拉开排阵间距、根路径虎鲸图标；入口/manifest/SOURCE_COMMIT 一致，缓存头 no-cache, must-revalidate，线上无旧太阳资源；浏览器验收 45 项与 CI 两项全通过 |
| 2027-01-01 11:39 CST | 80bccce478b661ae3ed609152647dde021cd8227 | 4b68312541c74b410bb1ed31d81e03add2fdcb5c02ef9bba0c70d0579795a12b | c31142805ae259fb22ba3474f0054e0e69ecaf82ec1fdb169b261a892a8bab58 | https://orca-tarot.app.workbuddy.host/?sharecode=KGGZNECAO2 | v0.18.0-c5389c7 | PR #23 年轮牌阵时钟/十二宫位切换 + 挂起 PWA 新版本提示条；干净构建 dist、install.sh 解压前清理沙箱旧资源，旧太阳图标 URL 已 404；入口/manifest/BUILD_COMMIT 一致，浏览器验收 45 项全通过 |

归档完整目录包、SHA256SUMS、manifest.json 和 SOURCE_COMMIT.txt；重要版本保存到 GitHub Release，不能只依赖会过期的 Actions 产物。域名保持原样；更换域名须另做历史迁移。

### v3 · 2026-10-27 07:21 CST

- 线上地址：https://a17db079dfdd07afb.app.workbuddy.host
- 应用源码 commit：`a88197e8404655c9ecde82f2e05c9c2845ffe7f5`
- 站点文件数：105
- 入口 HTML SHA-256：`cead0dd70e1d1f4dad760e87cdcd7f870f0bb252e99c5f5acbe30fe664d2f59f`（与 v2 同，本次仅改 app.js 的显示时序与服务端缓存策略，index.html 未变）
- 本次内容：
  - **修缓存**：发布服务由 `python3 -m http.server` 改为 `tools/serve.py`。入口 HTML 与 js/css 发 `no-cache, must-revalidate`（每次校验，变更即返回新内容）；带内容指纹的 assets 发 `public, max-age=31536000, immutable`。此前服务不发 Cache-Control，浏览器启发式缓存入口 HTML，是「更新提示」这类改动无法触达老用户的根因
  - **修显示时序**：安装引导占屏时更新提示曾整轮跳过，改为关闭引导后接着弹（iPhone Safari UA 实测 4/4）
- 线上核验：`/` 与 `/js/app.js` 均为 `cache-control: must-revalidate, no-cache`；指纹字体为 `public, immutable, max-age=31536000`；带 If-Modified-Since 请求返回 304；入口 200 且 SHA 与本地构建一致
- **已知局限**：已缓存旧副本的设备无法远程召回，`no-cache` 只对之后的请求生效；这类设备需等本地缓存自然过期或手动刷新，除非更换 URL。本次不做 URL 变更。
- 说明：发布时远程 main CI 未完成，未宣称已通过。

### v4 · 2026-12-22 23:16 CST · 新稳定地址

- 线上地址：https://orca-tarot.app.workbuddy.host/?sharecode=KGGZNECAO2
- appId：`wbapp_G3ebPOfJ49ZqcWQNPuDPxc`，绑定文件 `.wbapp_G3ebPOfJ49ZqcWQNPuDPxc.genie` 与 `.workbuddy/applications.yaml` 必须留在工作区，换会话或换机时一并保留，才能继续覆盖同一地址。
- 源码 commit：`b3481b6567e1116496547152c659de64317632c8`（PR #18 四季与年轮牌阵、并行合入的鲸鱼呼吸动画、PR #20 二维码更新）
- 入口 HTML SHA-256：`b7d2bbfd88c958345842f8c2bdce8fdb2173b82aa7a6392f2d5c4de8b7eb4ca6`
- manifest.json SHA-256：`3b2fd0e80e587688cd90e511d463e52059110ee8ddd6dfaea725233fe34a832d`
- 验证：线上入口与本地 `dist/index.html` 字节一致；`SOURCE_COMMIT.txt` 一致；`cache-control: no-cache, must-revalidate` 生效；线上 `js/share-qr.js` 注释与矩阵为新地址；本地 `tests/browser.cjs` 29 项全通过，main CI（chromium + webkit）通过。

**发布机制变更（重要）**

Workbuddy 数据面整包上传对 28–38 MB 的 `site-bundle.tar.gz` 有硬瓶颈：38.86 MB 触发 300 秒 `UND_ERR_HEADERS_TIMEOUT`，28.43 MB 在约 150 秒后返回 502。两次跨上海、南京区域且绕开本地代理，与本机网络无关。1.67 MB / 14 文件则稳定成功（7–33 秒）。

改用轻量发布目录 `work/publish-lite/`（约 2 KB：`index.html` 占位、`serve.py`、`install.sh`）：

1. 完整 `dist/` 打包为 `site-bundle.tar.gz`，作为 GitHub Release `v0.18.0-c5389c7` 的公开资源上传（沙箱从 GitHub CDN 下载 28.5 MB 约 3.5 秒）。
2. `installCmd` 为 `bash install.sh`，在沙箱 `/workspace` 下载并解压该资源，覆盖占位页。解压前先清空 `/workspace` 中除 `install.sh`、`serve.py` 外的旧文件（在整包已下载到内存后才清），避免复用沙箱累积旧指纹资产与已下线的资源。
3. `startCmd` 为 `sh -c 'python3 /workspace/serve.py "$PORT" --directory /workspace'`。必须经 `sh -c` 二次展开，否则工具以 `PORT=3000 <cmd>` 前缀启动时 `$PORT` 为空。
4. 发布 `directory` 固定为 `/Users/peric/Documents/Projects/OrcaTarot/work/publish-lite`，会复用同一 appId 与沙箱，地址不变。

以后更新此地址：构建 → `tar -czf /tmp/orcatarot-site-bundle.tar.gz .`（在 dist 内）→ `gh release upload v0.18.0-c5389c7 /tmp/orcatarot-site-bundle.tar.gz --clobber` → 重新发布 `work/publish-lite`。

- 二维码：`src/js/share-qr.js` 已按新地址重生成（version 4 / 33×33、EC L、byte 模式，因为 sharecode 查询大小写敏感）；`src/js/share.js` 调用 `drawShareQR` 时传入 `emblemSize`，使二维码在 132×132 区域内自适应缩放。
- 旧地址 `https://a17db079dfdd07afb.app.workbuddy.host` 未改动，其上的 `lx-history` 等 localStorage 记录不会自动迁移到新域名。
