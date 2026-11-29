# 隧道 .zip

此间之外，别有洞天。

策展：帅雨含、陈贝尔、陈婧怡。

## 在线浏览

- GitHub Pages：https://caascd-curation.github.io/A8-Tunnel/
- 现有展览网址：https://tunnel-zip-archive.rosy-bead-2625.chatgpt.site

网站包含 226 个案例、三维隧道、颜色与线索索引、关键词尺子和案例树。已包含最新的尺度取消选择及下方索引独立筛选修复。

## 文件与更新

`v2-integration-work/` 为 React / Three.js 源码，`public/` 保存案例图片、字体和音频，`docs/` 为可以直接发布的网页。

需要 Node.js 22 或更高版本。安装依赖后，可运行：

```sh
npm install
npm run dev
npm run build
```

构建会更新 `docs/`。将源码和 `docs/` 一起提交到 `main` 分支，GitHub Pages 即可重新发布。仓库 Pages 发布来源设为 `main` 分支的 `/docs` 文件夹。

网站已适配 `/A8-Tunnel/` 路径，首页、检索页和案例资源可直接访问。工作簿保留原样。
