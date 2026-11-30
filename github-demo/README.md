# 复比闪烁科技 · ValueJS GitHub Demo

复比闪烁科技的 ValueJS 公开演示。静态页面，可放到 GitHub Pages。打包、状态、自检都请求阿里云上的 ValueJsServer，页面里只有一条打包路径：标准保护、公开运行。没有时效，也没有体积选项。

## 本地

先启动后端（默认 `http://127.0.0.1:3100`）：

```bash
cd ../Ful-ValueJsServer && npm start
```

再开这个 demo：

```bash
cd github-demo
npm install
npm run dev
```

打开 http://127.0.0.1:5190 。`.env.development` 已指向本机后端。

## GitHub Pages

仓库 Settings → Secrets and variables → Actions → Variables：

- `VALUEJS_API_ORIGIN`：阿里云上 ValueJsServer 的公网根地址，例如 `https://valuejs.example.com`，不要末尾斜杠。
- `VALUEJS_CONTACT_EMAIL`：完成后反馈、认可、咨询/合作/投资要送到的邮箱，默认是 `634688344@qq.com`。
- `VALUEJS_CONTACT_URL`：也可以改成一个表单或 issue 地址。邮箱和网址至少填一个，否则访客的留言只会复制到剪贴板。

页面会展示复比闪烁科技的公开邮箱，并在“微信联系”中展示确认过的微信二维码。请在发布前确认二维码仍然是希望公开的联系方式。

推送到 `master` 或 `main` 后，工作流会构建 `github-demo` 并发布 Pages。后端需允许该 Pages 域名跨域；ValueJsServer 已默认放开 CORS。
