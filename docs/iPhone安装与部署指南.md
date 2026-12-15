# 山西扣点麻将 · iPhone 安装与免费部署指南

本游戏采用 **PWA（渐进式离线 Web 应用）** 架构打包，不需要 \$99/年苹果开发者账号，不存在免费签名 7 天过期问题，**添加到 iPhone 主屏幕后即可像原生单机 App 一样全屏离线游玩**。

---

## 一、如何免费发布到公网 HTTPS（二选一）

> **为什么需要 HTTPS？**  
> 苹果 iOS Safari 规定，只有通过 `https://`（或本机 `localhost`）打开的网页，才允许启用离线缓存（Service Worker），从而实现飞行模式断网单机游玩。

### 方案 A：零代码拖拽部署（Cloudflare Pages / Netlify Drop，最省心）

适合不想折腾 Git 命令的方式，只需 1 分钟：

1. 在项目根目录执行一次打包（当前已完成，产物就在 `dist/` 文件夹）：
   ```bash
   npm run build
   ```
2. 打开免费托管平台：
   - **Cloudflare Pages**（国内访问稳、无流量焦虑）：登录 [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** → **Upload assets**，直接把整个 `dist/` 文件夹拖进去部署；
   - 或使用 **Netlify Drop**：打开 [app.netlify.com/drop](https://app.netlify.com/drop)，把 `dist/` 文件夹拖进网页即可立刻生成一个永久 `https://xxxx.netlify.app` 链接。
3. 以后如果改了规则或界面，重新 `npm run build` 再把新的 `dist/` 拖上去更新即可。

### 方案 B：GitHub Pages 全自动发布（已配置好工作流）

项目已内置 [.github/workflows/deploy-pages.yml](file:///Users/lisiyuan/Desktop/kdd/.github/workflows/deploy-pages.yml)，支持相对路径 `./` 部署：

1. 在 GitHub 新建一个仓库（公开或私有均可），把本项目推送到 `main` 分支。
2. 进入 GitHub 仓库的 **Settings → Pages → Build and deployment**，将 **Source** 改为 **GitHub Actions**。
3. 每次代码推送到 `main`，GitHub 会自动运行 `npm run build` 并发布到 `https://<你的用户名>.github.io/<仓库名>/`。

---

## 二、把游戏安装到你的 iPhone 主屏幕

1. **打开 Safari**：在 iPhone 上用系统自带的 **Safari 浏览器**打开你部署好的 `https://...` 链接。  
   *(注：如果链接是从微信发给自己的，请先点微信右上角 `···` → **在 Safari 中打开**。)*
2. **等待离线缓存完成**：打开大厅后停留约 2–3 秒，点击大厅右上角 **「装到手机」**，确认状态已显示 **「可离线」**（说明 3D 牌桌、贴图与全部 44 条中文语音都已存入手机本地缓存）。
3. **添加到桌面**：点击 Safari 底部中间的 **分享图标（方框带向上箭头）** → 往下滑找到 **「添加到主屏幕」** → 右上角点 **「添加」**。
4. **断网单机测试**：回到 iPhone 桌面点 **「扣点麻将」** 图标启动，打开飞行模式（关闭 Wi-Fi 与蜂窝数据），再开一局确认 3D 牌桌与中文语音正常即可！

---

## 三、常见问题与局域网直连试玩

- **只在本机 Wi-Fi 下给手机试玩（不部署公网）**：  
  在项目根目录运行 `npm run preview:host`，电脑和 iPhone 连同一个 Wi-Fi，在手机 Safari 打开控制台打印的局域网地址即可体验完整生产版（局域网 HTTP 仅支持在线试玩，断网离线能力需配合上述 HTTPS 托管使用）。
- **如何锁定横屏？**  
  iOS 主屏幕 Web App 受系统安全限制无法由网页强制锁横屏；正常横拿手机（并确保控制中心没有开启“竖排方向锁定”）即可自动全屏横置游玩，竖拿手机时会自动显示横屏提示。
- **更新版本后手机没变化怎么办？**  
  联网状态下打开桌面上的「扣点麻将」，后台会自动静默拉取新版缓存，**完全上划杀掉 App 后重新打开一次**即可生效。
