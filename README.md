# fangge Christmas Tree

Vite + JavaScript + Three.js 的互动雪夜。可部署到静态托管，无登录、数据库、统计脚本或第三方 CDN。访客使用浏览器即可。

## 在 Windows 运行

安装 Node.js 22.12 或更新版本（含 npm），在本目录打开 PowerShell，执行

```powershell
npm install
npm run dev
```

打开终端打印的 Local 链接。按 Ctrl+C 停止。请通过 HTTP 服务访问，直接双击 index.html 无法正确加载 ES 模块和模型。

## 构建和验证

```powershell
npm run build
npm test
npm run preview
```

构建输出在本项目的 `dist/`。测试需要本机有 Google Chrome。测试自动启动临时预览服务器，通过 Playwright 使用软件 WebGL 和虚拟摄像头，检查页面渲染、聚散进度、旋转、触摸、音乐开关、权限拒绝、模型加载、关闭视频流和 Canvas 降级。运行 `node tests/look.mjs` 可在系统临时目录生成 1280、390、844、320 和 scatter 五张 PNG。设备模拟无法衡量真机帧率或实际识别准确率。

## 公开分享

GitHub Pages 使用 `/aurora-xmas-2026/` 子路径。仓库启用 GitHub Actions 为 Pages 的发布源后，推送到 `main` 会自动构建并发布。也可在 Actions 里手动运行部署。

上传到站点根目录的其他平台前，运行 `npm run build -- --base=./` 生成使用相对路径的构建产物。

1. 在支持 HTTPS 的静态网站托管平台新建站点，例如 Cloudflare Pages 或 Netlify。选择上传静态文件。
2. 上传此目录下的 `dist` 文件夹。若平台接受 ZIP，可上传部署包。确认站点根目录直接包含 index.html、assets、wasm、hand.task、landscape.webp 等文件或目录。请勿上传整个工作区。
3. 如果选择从代码仓库构建，将项目根目录指向含本 README 的文件夹。构建命令用 `npm ci && npm run build`，发布目录填 `dist`。平台已自动安装依赖时只需 `npm run build`。
4. 打开平台生成的 HTTPS 地址，在手机和电脑各试一次后即可分享链接。支持子路径部署，目录地址以 / 结尾。保留 .wasm 的 application/wasm 类型，避免将模型请求重写到首页。

## 玩法和隐私

- 轻点画面散开或重新聚合，左右拖动旋转。键盘可用左右方向键，Tab 选择按钮，Enter 激活。
- 左上角按钮统一开关音乐和音效。操作时背景音乐短暂降低后自动恢复，旋转时有轻微风铃声。默认静音，首次开启才加载本地《Winter Wind》（约 1.97 MB）。切换到后台会自动静音，返回后点按即可继续。
- 点击右上角“开启手势”才请求摄像头权限。允许后加载本地模型和一套 WASM 文件，首次约 19 MB。亮点和“关闭手势”表示开启。单手正对镜头，张掌散开，握拳聚合，拇指与食指捏合触发一束向上流动的星光。保持约半秒，避免遮挡。右上角会显示识别出的动作。收拢时将手指向掌心弯曲，捏指时保持其余三指自然伸展。
- 识别仅在本机浏览器中进行，页面不上传、不录制视频，也不请求麦克风。关闭手势或切换到后台会停止视频流。若权限被拒绝、设备不支持或模型加载失败，仍可点击和拖动。摄像头需要 HTTPS 或 localhost。
- 支持系统减弱动态效果设置，开启时跳过自动旋转、飞雪和过渡，捏合改为静态祝福。WebGL 2 不可用时切换到 Canvas 轻量版，空间光效会简化。

## 文件与资源

- index.html 和 src/style.css 管理文案、签名与响应式排版。src/particles.js 生成三维坐标，src/scene.js 负责着色器、透视投影与性能调节。初始预算为 16000 或 34000 个粒子，低帧率时进一步调整绘制数量和分辨率。
- src/main.js 管理交互和页面生命周期。src/hands.js 提供手势识别。public/wasm 来自 @mediapipe/tasks-vision 0.10.32，升级时请同步替换。public/hand.task 来自 [MediaPipe Hand Landmarker float16 v1](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task)。
- 雪山背景和站点图标复用工作区原有素材。标题使用 Cormorant Garamond，签名使用 Mrs Saint Delafield。中文祝福是 Noto Serif SC 的局部字形子集，新增汉字会回退到系统字体。第三方许可位于 public/licenses。



## 新增手势和玩法菜单

右上角「玩法」列出六种操作。不开摄像头也可点按菜单体验，旋转按钮每次转动 45 度。开启手势后，以下动作建议保持约半秒。

- 比 V（伸展食指与中指并分开）会组合成粒子爱心，握拳恢复圣诞树。
- 只伸直食指，等右上角显示「旋转」后左右移动。手指移出镜头后重新定位。
- 同时伸出食指、中指和无名指，收起小指，依次切换冰蓝、紫罗兰和暖金。再次换色前先放下手约半秒。
- 手势识别测试用模拟关键点验证动作到渲染的响应，真实环境下的效果会受光照、遮挡和镜头角度影响。

隔空旋转优先使用经典 Web Worker 运行 MediaPipe，每次只处理一帧，不堆积视频。页面根据动画帧间隔平滑更新角度。浏览器不支持后台识别时，自动回退至较低采样频率的主线程模式。静态托管请保留 assets 中的 hand-worker 和 hand-model 脚本，若配置了 CSP，应允许本站 worker。

手势模型与 WASM 资源在首次点击「开启手势」时下载，支持进度显示与停滞自动重试；下载完成后会持久存入浏览器 Cache（`aurora-hand-<版本>`）以便二次打开直接命中。若升级 MediaPipe 或替换 `hand.task`，需同步更新 `src/asset-cache.js` 中的 `CACHE` 名称。

## 隐藏贺卡

树上有 6 颗可交互的暖金色小星星，随树旋转，背面隐藏。点按星星即可读信。开启手势后，伸直食指上下选信，稍停至小信封显现，可轻捏打开，也可继续指住约 1 秒，等待进度圈走满。中途移开手不会自动拆信，选中状态保留约 1.8 秒供捏指。读信时张掌或捏指翻到下一封，握拳收起。键盘可用左右方向键翻页、Esc 收起。文案和挂点在 src/cards.js 中。仅在树形态下显示，未在访客玩法菜单中列出。


## 星系与流光

WebGL 版开场从四臂星系旋转聚合成树。张掌或点击散开可重现星系，握拳或再次点击可回到树。双流光沿树枝、星系或爱心轮廓移动。未选中贺卡时捏指，或在「玩法」点击星光烟花，可触发光波、湖面涟漪和粒子烟花。减弱动态效果模式和 Canvas 降级模式会简化特效。

src/scene.js 控制形态和粒子着色，src/trails.js 用额外一批粒子绘制流光与火花。执行 npm run build 后可运行 node tests/motion.mjs 在 Chrome 中检查动画关键帧。此测试使用固定时间步长，不是实际设备帧率测试。


## 极光、倒影与互动演出

- 星系先收成两条旋转的粒子带，再逐层组成圣诞树。点击可中途反向变形。划过树枝时，指针附近的粒子会随之卷动。点击树顶星星、捏指或点「玩法」中的「星光烟花」，可以触发三段烟花。已选中贺卡时，捏指仍优先拆信。
- WebGL 版本在 src/optics.js 中使用当前帧的粒子纹理生成柔光和冰面倒影，另外用两层网格绘制极光。src/scene.js 负责双螺旋、树形和爱心之间的变形，src/trails.js 绘制烟花、光带与涟漪。移动端限制渲染分辨率和几何密度。系统减弱动态效果开启时保留静态画面，Canvas 兼容模式不包含完整光效。
- npm run build 后，运行 npm test 验证交互，node tests/motion.mjs 验证桌面与手机尺寸下的关键帧、星星点击和指针扰动。运行 node tests/preview.mjs 可从本机 Chrome 导出约 11.3 秒的无声预览 delivery/preview.webp。它用固定时间步长采样，24 帧/秒，不用于测量设备性能，不会被打进 dist。


## 音频与来源

背景音乐为 wipics 的 [Winter Wind](https://opengameart.org/content/winter-wind)，作品页面标注 CC0 / Public Domain。原始 MP3 随站点分发，详情见 public/licenses/winter-wind.txt。程序将短尾音混入开头，按 80 秒循环。测试和访问均不需要外部音频服务。

src/music.js 使用 Web Audio 实时合成冰晶铃声、风声、三段烟花及拆信和翻页声。读信时降低音乐音量，关闭贺卡后恢复。若音频加载失败，左上角可重试。npm test 包括音频加载失败与重试、输出非静音、暂停恢复及离线混音测试。delivery/audio-preview.mp3 为 16 秒试听片段，不包含在静态网站中。之前导出的 preview.webp 为无声画面预览。
