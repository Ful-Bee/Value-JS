# ValueJS GitHub Demo

ValueJS JavaScript source protection demo by 复比闪烁科技.

公开页面位于 [`github-demo/`](github-demo/)，保护请求发送到单独部署的
ValueJsServer 后端。

本公开仓库不包含 ValueJsServer、ValueJsCore、数据库连接串或服务端密钥。

## 开发

先装依赖（前端 + 后端各一次）：

```bash
cd ../Ful-ValueJsServer && npm install
cd ../Ful-ValueJs && npm install
```

启动（同时拉起 Express :3100 与 Vite :5188）：

```bash
npm run dev
```

打开 http://127.0.0.1:5188/#/flow

GitHub Pages 用的精简 demo 在 [`github-demo`](github-demo/README.md)：只有一条打包路径，请求发到阿里云上的 ValueJsServer。

仅前端（需已有打包服务）：

```bash
npm run dev:web
```

## 流程

1. **源码** — 拖入 / 选择 JS，或加载示例
2. **保护** — 性能 / 平衡 / 保护优先；字符串阈值、循环 IR、输出 CJS/UMD
3. **运行策略** — 公开 / 强制时效 / 私有化（公钥）；导出文件名
4. **打包** — 进度与日志
5. **完成** — 下载产物；进入本步自动跑自检（也可手动重跑）。通过 = 产物可加载、主导出可运行（构造器可 `new`），且引擎指纹与内嵌 WASM 属于当前核心。不依赖全局 `_VJS_` / boot 日志，也不绑定具体业务 API。

## 保护边界（请先在团队内对齐口径）

ValueJS 的目标是**抬高自动化复用与人工逐块建模的成本**，不宣称"本地不可逆向"：

- 防的是顺手扒源码、脚本批量脱壳、解码表示跨包复用；
- 防不了用户在自己的机器上完全控制运行时（内存、调试器、JS 运行时钩子和 WASM import 都可被读写）；
- 真正的授权边界必须由**服务端签发并验签**，客户端门控只能作为体验层；
- 交付档刻意保持 slim：不写构建机指纹、不嵌运行期完整性 JSON，避免把可追踪信息送给客户。

自检里的 `engine_fingerprint` 只回答"这个包是否由当前引擎产出"，不回答"是否已经不可破解"。

## API

- `POST /api/valuejs/selfcheck` — 传入 `outputContent`、`outputFormat`、`umdGlobalName`；Core `runPackedBundleSmoke`：加载 + 主导出 + 可构造（可选 `behaviorProbes` 由调用方注入）

由 `Ful-ValueJsServer` 提供，Vite 代理 `/api/valuejs` → `http://127.0.0.1:3100`：

- `GET /api/valuejs/status`
- `POST /api/valuejs/pack`
