# AGENTS.md - 家庭保险资产管理系统

## 项目概述
Python + Vue 3 全栈家庭保险管理系统，支持 FastAPI 异步模式与标准库零依赖降级双模运行。

## 快速启动

### 本地开发
```bash
# 方式一（推荐）：使用 Makefile 一键启动热更新全栈环境
make dev

# 方式二：手动分终端启动
# 终端 1 启动后端服务 (端口 8088)
python3 backend/main.py

# 终端 2 启动前端热更新开发服务器 (端口 5173，自动反向代理到 8088)
cd frontend && npm run dev

# 构建前端生产包
make build   # 或 cd frontend && npm run build
```

### Docker 部署
```bash
cp .env.example .env  # 可选：设置 ACCESS_PASSWORD
docker compose up -d
```

## 架构要点

### 双模运行机制
- **FastAPI 模式**：安装 `backend/requirements.txt` 后自动启用，高性能异步
- **标准库模式**：无依赖时自动降级为 `ThreadingHTTPServer`，零配置运行
- 入口文件：`backend/main.py`（亦支持 `backend/server.py`）根据依赖自动选择引擎

### 数据存储
- JSON 文件存储于 `data/` 目录，原子写入 + 自动备份轮转
- 核心文件：`policies.json`、`history_payments.json`、`vehicles.json`、`payment_records.json`
- 修改数据时务必理解 `storage.py` 的拆分保存逻辑

### 前端技术栈
- Vue 3 + Vite + Tailwind CSS + Chart.js
- 构建产物输出到 `frontend/dist/`，后端自动托管
- 开发时通过 Vite proxy 转发 `/api` 请求到后端

## 环境配置

复制 `.env.example` 为 `.env`，可配置：
- `ACCESS_PASSWORD`：留空=免密，填写后开启 HMAC 鉴权
- `PORT`：服务端口，默认 8088
- `HOST`：监听地址，默认 0.0.0.0

## 开发注意事项

### 后端修改
- `backend/config.py`：路径与环境变量解析，修改目录结构时需同步更新
- `backend/storage.py`：原子写入逻辑，新增数据文件需在此注册
- `backend/app_fastapi.py`：API 路由定义，新增接口在此添加
- 认证逻辑：`ACCESS_PASSWORD` 为空时所有接口免鉴权

### 前端修改
- 开发服务器自动代理 API，无需处理跨域
- 构建后需重新启动后端才能看到变更（`dist/` 是静态托管）
- 组件位于 `frontend/src/components/`，视图位于 `frontend/src/views/`

### 数据表格规范（列宽与吸顶交互）
系统中涉及多列展示的数据列表（如车险列表、缴费台账等），必须统一遵循以下表格交互与排版规范：
- **容器与结构声明**：
  - 外层容器使用 `overflow-x-auto custom-scrollbar`，表格标签声明 `w-full border-separate border-spacing-0 text-xs`，并根据列数设定合理的最小总宽度（如 `min-w-[1180px]` 或 `min-w-[1260px]`）。
  - 使用 `border-separate border-spacing-0` 配合单元格的 `border-b border-slate-100`，确保 Sticky 固定列在横向滚动时边框和背景不穿透、无错位。
- **头尾吸顶固定（Sticky 布局）**：
  - **头部核心标识列**（如车牌号、应缴日期等）：
    - `th` 声明 `sticky left-0 z-20 bg-slate-50 py-3.5 px-4 whitespace-nowrap min-w-[...] shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)] border-r border-slate-200/80`；
    - `td` 声明 `sticky left-0 z-10 py-3 px-4 whitespace-nowrap shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)] border-r border-slate-200/80`。
  - **尾部核心操作列**：
    - `th` 声明 `sticky right-0 z-20 bg-slate-50 py-3.5 px-4 text-right whitespace-nowrap min-w-[...] shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.06)] border-l border-slate-200/80`；
    - `td` 声明 `sticky right-0 z-10 py-3 px-4 text-right whitespace-nowrap shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.06)] border-l border-slate-200/80`。
  - **中间字段列**：均必须设置显式的 `whitespace-nowrap` 与具体的 `min-w-[...]`（禁止自适应缩窄折行），在不同分辨率下平滑横向滚动。
- **整行 Hover 底色联动**：
  - 行标签 `tr` 增加 `group hover:bg-slate-50/80 transition-colors`；
  - 固定列的 `td` 必须显式声明对应底色并联动悬停，例如：`:class="item.status === 'due' ? 'bg-amber-50/90 group-hover:bg-amber-100/90' : 'bg-white group-hover:bg-slate-50/90'"`，坚决杜绝因固定列背景缺失或白底盖住导致的底色割裂。
- **参考实现样例**：
  - 车险列表：`frontend/src/components/vehicle/VehicleTable.vue`
  - 缴费台账：`frontend/src/views/PaymentsView.vue`

### 验证与测试规范
- 接口与服务验证可以使用 `curl` 等命令行工具，**不使用浏览器处理**
- 需浏览器验证时仅指出具体操作步骤与预期效果，进行后续手动验证

### 数据兼容
- `data/insurance_data.json` 是旧版聚合文件，系统自动兼容读取
- 新数据写入时会同步备份到 legacy 文件（冷备）
- `data/backups/` 保留最近 10 个版本的自动备份

## 常见问题

### 端口占用
直接以标准库运行时会尝试下一端口。FastAPI 和 `make dev` 需要先处理端口占用或修改 `PORT`。

### 前端未构建
双击启动脚本或 `make start` 可在缺少前端产物时执行构建。直接运行 Python 只提供 API 和构建提示。

### 数据损坏恢复与备份管理

服务使用分表和聚合冷备，写入时校验数据版本。分表损坏或缺少已登记的分表时，服务尝试读取冷备并暂停写入及附件清理。完整操作说明见 [README](README.md)。

- 停服后备份整个 `data/`，包括隐藏文件和附件。JSON 快照只保存附件引用。
- 使用 `python3 backend/restore.py list [模块名]` 查看快照。恢复只接受完整文件名，执行 `python3 backend/restore.py restore <完整快照文件名>`。
- 恢复前保留 `pre_restore_` 副本。选择完整聚合冷备会同时还原各分表，需确认目标。单独复制聚合文件不会覆盖仍可读的分表。
- 旧版纯保单备份只能明确选择部分导入。整库恢复前先在各设备处理待同步记录。

## 版本发布与 CHANGELOG 规范

每当需要更新或发布新版本（如 `vX.Y.Z`）时，所有 AI Agent 及开发者必须严格遵守以下规范：

1. **版本号多文件同步更新**：必须**同时更新** `package.json`、`package-lock.json` 中的 `version` 字段。
2. **CHANGELOG 保持精简干练**：在 `CHANGELOG.md` 中撰写更新说明时，内容必须**保持简洁干练**，使用短句精准概括核心改进点，严禁大段冗长叙述。
3. **禁止直接执行 Git 提交**：严禁直接调用命令执行 `git commit`、`git push` 或创建标签等提交操作；应在回复中生成规范精准的建议 Git 命令（包含推荐的提交信息与 Tag 命令），由用户确认后手动执行。



