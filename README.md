# 融合平台 (Ronghe Platform) 🚀

> **跨境电商广告投放辅助工具** | 面向 Facebook 广告优化师，一站式整合「图片拼接 → 视频合成 → 广告表格生成」完整工作流，数据自动流转，减少手动复制粘贴，显著提升素材制作与投放效率。

---

## ✨ 核心功能

### 📊 广告投放表格生成（核心模块）

- **三种工作模式**：标准 1:1 / 轮播视频 3:1 / 拼图对齐 N:1
- **三种数据输入方式**：
  - 手动填写：文本框中按行输入商品 ID / SPU / 链接，支持空格、逗号、顿号批量粘贴
  - Excel 导入：上传 `.xlsx`，自动识别表头，只导入「商品属性 \*=M」的行
  - 外部同步：拼图外链或视频链接自动从工具页同步过来
- **拼图模式数据对齐**：以拼图外链为锚点自动匹配商品 ID / SPU，补全缺失项、覆盖不匹配项
- **批量生成 Facebook ABO Excel 表格（300+ 字段）** 与 **URL 重定向 CSV**
- **本地素材模式**：粘贴 SPU 自动匹配展示产品图，批量上传视频/图片素材 → 转存 OSS → 生成四位随机**素材编号**并与 SPU 绑定，便于广告数据归因；也可跳过编号直接填表，OSS 链接自动与 SPU 对齐
- **投放配置**：广告域名、像素、预算、国家、受众、年龄、广告语、标题、素材形式等，支持固定部分商品 ID、排除国家、进阶赋能型受众等高级选项

### 🎬 视频生成

- 上传可变图片 + 固定结束图，**轮播模式下每 3 张合成一个视频**
- 支持 **9 种背景音乐**（维京 / 女巫 / 滑雪系列），支持拖拽排序图片顺序
- FFmpeg 后端合成 MP4，生成后自动通过网关 `/api/upload-video` 上传到正式图床并返回 OSS 链接
- 视频链接自动同步到广告投放页

### 🧩 图片拼接

- 批量下载 / 上传素材图片
- 多种拼图版式（p3 / p4 / p5 / p6 等），画布拖拽布局，调整比例与间距
- 拼图生成并上传统一图床，外链自动同步到广告投放页（拼图对齐模式）

### 🔗 平台旁路能力

| 能力 | 说明 |
|------|------|
| 链接同步 | 通过 API 在广告页、视频页、拼接页之间传递图片 / 视频链接 |
| 会话隔离 | 基于 `x-session-id` 的多用户数据隔离 |
| 全局产品 ID | 全局递增计数器，确保产品编号不重复 |
| 批量数据管理 | 按会话持久化批次号、Ad Set 序号 |
| 素材归因 | 素材编号与 SPU 绑定，支持广告数据归因 |

---

## 🏗️ 系统架构

```
                用户浏览器
                    │
                    ▼
        ┌─────────────────────────┐
        │  Nginx 反向代理 + 静态文件 │  (:8081→80，前端 dist)
        └───────────┬─────────────┘
                    │
      ┌─────────────┼────────────────┐
      ▼             ▼                ▼
 /ronghe/        /api/            /temp/ /uploads/
 前端 SPA    api-gateway (:18083)   网关静态资源（图片缓存）
                │      │
                │      └──▶ tuchuang-backend 统一图床 (:3001)
                ▼
        video-service (:18091, Python + FFmpeg)
                │
                ▼
            MySQL 8.0 (:3306)
```

### 服务与端口

| 端口 | 服务 | 说明 |
|------|------|------|
| 18080 | 前端 (Vite Dev) | 开发模式前端入口 |
| 18083 | API 网关 (Node.js) | 统一入口：ABO 表格生成、URL 重定向、图片代理、视频上传 |
| 18091 | 视频服务 (Flask) | 图片拼接 + 视频合成 |
| 3001 | 统一图床 (tuchuang-backend) | 容器内访问，素材 / 拼图 / 视频 OSS 上传 |
| 3306 | MySQL 8.0 | 平台数据库 |
| 8081 | Nginx (Docker) | 生产容器对外映射端口 |

---

## 🛠️ 技术栈

| 层 | 技术 |
|----|------|
| 前端 | Vue 3 + Vite + Pinia + Element Plus + Axios |
| API 网关 | Node.js + Express |
| 视频服务 | Python + Flask + FFmpeg + Pillow |
| 图床服务 | Node.js（独立仓库 `tuchuang-backend`） |
| 数据库 | MySQL 8.0 |
| 反向代理 | Nginx (Alpine) |
| 认证 | OAuth2 Proxy + 钉钉 OIDC（骨架已就绪，待启用） |
| 容器化 | Docker + Docker Compose |
| 部署路径 | 前端 `/ronghe/` 子路径（非根路径） |

---

## 📂 项目结构

```
ronghe-platform/
├── api-gateway/            # Node.js API 网关（路由、ABO 生成、代理、鉴权）
│   ├── server.js           # 主入口
│   ├── adName.js / adSetName.js / adArchitecture.js  # 广告命名与结构
│   ├── urlRedirect.js      # URL 重定向 CSV
│   ├── materialMapping.js  # 素材编号与 SPU 关联
│   ├── mediaUpload.js      # 素材/媒体上传
│   ├── integrationAuth.js  # FB 平台集成鉴权
│   └── ...（含对应单元测试 .test.js）
├── frontend/               # Vue 3 前端
│   └── src/
│       ├── views/          # AdCampaign / VideoGeneration / ImageStitch / Dashboard ...
│       ├── stores/         # Pinia 状态管理
│       ├── router/         # 路由配置
│       ├── services/       # API 请求封装
│       └── utils/          # 批处理 / 格式化 / Excel 解析 / 校验
├── video-service/          # Python + FFmpeg 视频合成服务
│   ├── app.py              # Flask 主程序
│   ├── vendor/ffmpeg/      # video_generator 外部模块（见 FAQ）
│   └── requirements.txt
├── nginx/                  # Nginx 配置（default.conf.template）
├── scripts/                # 测试与冒烟脚本
├── docs/                   # Docker 部署说明等
├── docker-compose.yml      # Docker Compose 编排
├── install.bat             # 一键安装依赖（Windows）
├── start_demo.bat          # 一键启动服务（Windows）
├── start-dev.bat           # 备用启动脚本（Windows）
└── env.example             # 环境变量示例
```

---

## 📥 快速开始（本地开发，Windows）

### 1️⃣ 环境准备

- **Node.js (v16+)**：[下载地址](https://nodejs.org/)
- **Python (v3.8+)**：[下载地址](https://www.python.org/)
- **FFmpeg**：核心组件，安装后需将 `bin` 目录加入系统 PATH，或在 `.env` 中指定完整路径 [下载指南](https://www.gyan.dev/ffmpeg/builds/)
- **Git**：[下载地址](https://git-scm.com/)

### 2️⃣ 克隆项目

```bash
git clone <本项目仓库地址>
cd ronghe-platform
```

### 3️⃣ 安装依赖

**方式一：一键安装（推荐）**

双击根目录下的 `install.bat`，脚本会自动检测 Node/Python 环境，并安装：
- 根目录、`frontend`、`api-gateway` 的 Node 依赖
- `video-service` 的 Python 依赖

**方式二：手动安装**

```bash
# 根目录
npm install
# 前端
cd frontend && npm install && cd ..
# API 网关
cd api-gateway && npm install && cd ..
# 视频服务
cd video-service && pip install -r requirements.txt && cd ..
```

### 4️⃣ 配置环境变量

```bash
# Windows
copy env.example .env
# Mac / Linux
cp env.example .env
```

编辑 `.env`，至少配置以下内容：

```ini
# 必须配置：你电脑上 FFmpeg 的实际路径（Windows 示例）
FFMPEG_PATH=C:\ffmpeg\bin\ffmpeg.exe

# 前端地址（开发用）
FRONTEND_URL=http://localhost:18080

# 部署到公网时，将浏览器访问地址填入 CORS 白名单（多个用英文逗号）
CORS_EXTRA_ORIGINS=http://YOUR_PUBLIC_IP:8081

# 可选：统一图床下游地址（云端默认走 tuchuang-backend）
# TUCHUANG_BACKEND_URL=http://tuchuang-backend:3001

# 可选：视频服务通过网关上传 OSS（非 Compose 部署时按实际网关地址覆盖）
# VIDEO_OSS_UPLOAD_URL=http://api-gateway:18083/api/upload-video
```

### 5️⃣ 启动系统

**方式一：一键启动（推荐）**

双击根目录下的 `start_demo.bat`，自动开启三个终端窗口：

| 终端 | 服务 | 地址 |
|------|------|------|
| 前端 | Vite Dev Server | http://localhost:18080 |
| API 网关 | Node.js | http://localhost:18083 |
| 视频服务 | Python Flask | http://localhost:18091 |

**方式二：手动启动（3 个终端）**

```bash
# 终端 1 - 视频服务（先启动）
cd video-service && python -u -B app.py

# 终端 2 - API 网关
cd api-gateway && npm start

# 终端 3 - 前端
cd frontend && npm run dev
```

访问 **http://localhost:18080** 即可使用。

---

## 🐳 Docker 部署（生产）

> 详见 [docs/Docker部署说明.md](docs/Docker部署说明.md)。

### 1. 准备环境

- 服务器已安装 Docker + Docker Compose
- 项目根目录创建 `.env`（参考 `env.example`），填写强密码与 `CORS_EXTRA_ORIGINS`

### 2. 构建与启动

```bash
cp env.example .env
# 编辑 .env：强密码、CORS_EXTRA_ORIGINS（公网访问填 http://你的公网IP:8081）

docker compose build
docker compose up -d
docker compose ps
```

> 注意：`docker-compose.yml` 中图床服务 `tuchuang-backend` 默认从同机 `../tuchuang-backend` 源码构建，其私密配置写在图床仓库自己的 `.env`。

### 3. 访问

```
http://服务器IP:8081/ronghe/
```

> 前端构建产物需先放入 `frontend/dist`（`npm run build`），否则 Nginx 会返回 403/404。

### 4. 常用运维命令

| 目的 | 命令 |
|------|------|
| 启动（后台） | `docker compose up -d` |
| 停止 | `docker compose stop` |
| 停止并删除容器 | `docker compose down` |
| 查看状态 | `docker compose ps` |
| 改代码 / `.env` 后重建 | `docker compose up -d --build` |
| 查看网关日志 | `docker compose logs --tail=50 api-gateway` |

---

## 🧪 测试

```bash
# 前端单元测试（Vitest）
cd frontend && npm run test

# 整站 HTTP 冒烟（需服务已启动，默认探测 127.0.0.1:8081）
npm run test:smoke

# 服务器无 Node 时，用 Docker 运行
./scripts/run-frontend-tests-docker.sh   # Vitest
./scripts/run-smoke-docker.sh            # HTTP 冒烟
SMOKE_BASE_URL=http://你的公网IP:8081 ./scripts/run-smoke-docker.sh
```

---

## ❓ 常见问题

**FFmpeg 报错 / 视频生成失败？**
- 确保 `.env` 中 `FFMPEG_PATH` 指向 `ffmpeg.exe` 的完整绝对路径，或将 FFmpeg 加入系统 PATH。

**`video_generator.py` 缺失？**
- 视频功能依赖外部模块 `video-service/vendor/ffmpeg/video_generator.py`。若缺失，请将外部工程的该文件放入该目录，或设置环境变量 `VIDEO_GENERATOR_DIR` 指向其所在目录，详见 `video-service/vendor/README.md`。

**CORS 403（CORS policy violation）？**
- 用公网 `http://IP:8081` 访问时，请在 `.env` 中配置 `CORS_EXTRA_ORIGINS=http://你的公网IP:8081`，然后 `docker compose up -d --build api-gateway`。

**端口占用？**
- 请关闭占用 18080 / 18083 / 18091 端口的程序，或在 `.env` 中重新指定对应端口。

**拼图缩略图不显示（`/temp/...` 裂图）？**
- 检查 Nginx 是否配置了 `location /temp/` 反代到 `api-gateway`（仓库 `nginx/default.conf.template` 已内置），修改后 `docker compose restart nginx`。

**依赖安装缓慢 / 失败？**
- Node 依赖：建议开启代理。
- Python 依赖：可手动指定国内镜像源：
  ```bash
  pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
  ```


## 📄 License

MIT License © 2026 融合平台（Ronghe Platform）
