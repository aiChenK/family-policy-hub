# 家庭保险资产管理系统

Python + Vue 3 全栈应用，管理家庭成员、人身险、车辆与车险、缴费记录及保单附件。数据存储在本地 JSON 文件中，支持 FastAPI 和 Python 标准库双模运行。

启动、部署、升级与备份操作详见 [README.md](README.md)。

## 项目结构

### 后端

- `backend/main.py` 为启动入口，`backend/server.py` 为兼容入口。优先使用 FastAPI + Uvicorn，缺少依赖时降级为 `ThreadingHTTPServer`。核心功能必须保持标准库模式可用。
- `backend/api.py` 处理共享请求逻辑。新增或修改接口时，同时核对 `backend/app_fastapi.py` 和 `backend/app_standard.py` 的路由、鉴权、请求限制及响应行为，保持双模兼容。
- `backend/config.py` 管理目录、数据文件路径及环境配置。调整目录结构时同步更新。
- `backend/storage.py` 为统一存储入口。`storage_json.py` 负责业务分表、版本校验及批次提交，`storage_attachments.py` 负责附件，`storage_ai.py` 负责识单配置。
- `backend/ai_service.py` 负责外部模型调用与保单解析。

### 前端

使用 Vue 3、Vite、Tailwind CSS、Chart.js 和 PDF.js。以下路径相对 `frontend/src/`。

- `App.vue` 组织页面、共享状态及跨模块统计。
- `views/` 存放页面，`components/` 存放组件，`composables/` 管理数据加载、保存、鉴权及业务操作。
- `api/index.js` 统一处理接口请求、认证令牌和离线缴费队列。
- `utils/payment-schedule.js` 统一计算缴费排期、保费和保障状态，`utils/vehicle-helpers.js` 负责车险保障及续保判断。各页面复用这些逻辑。

## 数据与接口约束

### 存储与一致性

- 同一 `data/` 目录只允许一个服务进程写入。
- 新增业务分表时，在 `backend/config.py` 定义路径，并同步维护 `backend/storage_json.py` 的 `TABLES`、`DEFAULTS`、读写转换及校验逻辑。核对前端保存、导入导出和恢复流程。
- 兼容旧版 JSON。优先读取分表，`data/insurance_data.json` 作为聚合冷备。业务写入通过统一存储入口，在同一批次内原子替换相关分表和冷备。
- 保留 `.pending.json` 及其关联临时文件，读取时继续完成未提交的批次。
- 分表损坏、已登记分表缺失或冷备异常时，尽可能提供只读数据。`_meta.issues` 非空时暂停业务写入和附件清理，禁止用空数据覆盖原文件。

### 保存与冲突处理

- 从 `GET /api/data` 获取并保留 `_meta`。常规修改向 `POST /api/data/changes` 提交 `{ _meta, changes }`，按受影响的分表提交完整字段。
- 保单和成员共用一张表，保存时同时提交 `policies`、`members`、`familyMembers`、`memberSummary`。
- 单笔缴费使用 `POST /api/payment-records/confirm`，提交 `_meta`、`recordKey`、`confirmation` 和 `expected`。迁移 `oldKey` 时提供新旧两键的原值，不存在的值填 `null`。
- 缺少版本或发生冲突时保留草稿，重新读取并核对差异。禁止直接重发旧数据覆盖新资料。
- `POST /api/data` 仅用于显式整库恢复，必须携带当前 `_meta`、`restore: true` 和全部业务分表。旧版纯保单备份只能经明确确认后部分导入。

### 鉴权与隐私

- `ACCESS_PASSWORD` 为空时免密访问，设置后使用 HMAC 签名令牌。除登录和认证状态查询外，业务接口及附件访问均须执行鉴权。
- 前端令牌保存在当前标签页的 `sessionStorage`，通过 `Authorization: Bearer` 请求本站 API。禁止将令牌放入附件 URL。
- 离线缴费仅在具备加密能力时暂存，按数据集隔离，联网后由用户核对并手动同步。保留未同步记录，禁止跨库自动重放。
- AI 配置优先读取 `data/ai_settings.json`，文件不存在时才读取环境变量。前端仅接收脱敏密钥，切换服务地址须重新提供密钥。
- 测试 AI 连接会向外部服务发送密钥，识单还会发送文件相关内容。不得将真实保单或密钥用于未经授权的验证。

### 附件与恢复

- 删除业务记录或移除附件引用时保留原件。物理删除仅通过附件清理流程执行，重新核对引用、文件版本及 24 小时保护期，只删除用户确认的文件。
- JSON 快照只保存附件引用。升级或恢复前先处理各设备待同步记录，停服并备份整个 `data/`，包括隐藏文件和附件。
- `data/backups/` 保留每张业务表最近 10 份自动快照、聚合冷备最近 5 份，`pre_restore_` 恢复前副本独立保留。
- 使用 `python3 backend/restore.py list [模块名]` 查看快照。恢复须明确目标并使用 `python3 backend/restore.py restore <完整快照文件名>`。
- 恢复完整聚合快照须输入 `RESTORE`，会替换全部业务分表。单独复制聚合文件不会覆盖仍可读取的分表。恢复后数据集标识会更新。

## 核心业务规则

### 保单与缴费

- 在保状态结合保障起止日和停保状态判断，到期日当天仍在保。兼容旧版 `coverageDates` 和终身保障。
- 区分按期记账、已确认缴费、扣款异常、已忽略及待续保。忽略单期缴费可以恢复，不改变保单的续保事实。
- 一年期人身险单独生成续保提醒，登记续保后延长保障期并生成下一保险年度排期。登记续保与确认实际扣款分别处理。
- 月缴、季缴区分每期金额和全年总额。按全年总额拆分时以分为单位，保证各期合计准确。
- 停缴后不再生成截止日之后的预测期次，保留已有明确记录。变更缴费频次时保留历史频次和保费，避免年度记录与分期记录重复计费。
- 年度预算按在缴保单的约定年费计算，单期实缴调整只影响台账和支出趋势。

### 成员、企业与车辆

- 家庭多人保单按主被保人承担或参保成员均摊计算保费。成员改名时同步更新关联保单、车辆及成员汇总。
- 企业改名时同步更新关联车辆，删除企业前先解除或转移车辆归属。
- 车险按当期有效保单统计保障和保费。下一期保障连续时停止续保提醒，有空档时仍须提醒。
- 车险缴费按保单记录 ID 区分，兼容旧版按车辆和年份生成的确认记录。同年多份保单不得重复继承同一笔旧确认。

## 多列表格规范

车险列表、缴费台账等多列数据表格统一遵循以下要求。

- 外层使用 `overflow-x-auto custom-scrollbar`，表格使用 `w-full border-separate border-spacing-0 text-xs`，按列数设置总最小宽度，如 `min-w-[1180px]`。
- 中间列显式设置 `whitespace-nowrap` 和具体的 `min-w-[...]`，禁止缩窄折行。表体单元格使用 `border-b border-slate-100`。
- 首列固定核心标识，末列固定操作区。固定列的 `th` 和 `td` 同时应用对应方向的定位、分隔线及阴影。

| 位置 | 公共样式 |
| --- | --- |
| 首列 | `sticky left-0 border-r border-slate-200/80 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)]` |
| 末列 | `sticky right-0 text-right border-l border-slate-200/80 shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.06)]` |
| 固定列表头 | `z-20 bg-slate-50 py-3.5 px-4 whitespace-nowrap min-w-[...]` |
| 固定列表体 | `z-10 py-3 px-4 whitespace-nowrap` |

- 普通行使用 `group hover:bg-slate-50/80 transition-colors`。固定列必须显式设置背景色及 `group-hover` 状态，特殊状态行同步使用对应底色。
- 验收时确认不同屏宽下横向滚动平滑，固定列无穿透、错位或悬停底色割裂。

参考实现：

- `frontend/src/components/vehicle/VehicleTable.vue`
- `frontend/src/components/payment/PaymentTable.vue`

## 开发与验证

### 常用命令

以下命令均从项目根目录执行。前端使用 Node.js 24 和 npm，后端支持 Python 3.9+。

| 命令 | 用途 |
| --- | --- |
| `make dev` | 启动后端及 Vite 热更新开发环境 |
| `NO_BROWSER=1 python3 backend/main.py` | 单独启动后端并禁止自动打开浏览器 |
| `npm --prefix frontend run dev` | 单独启动前端开发服务器 |
| `make build` | 构建前端到 `frontend/dist/` |
| `make start` | 启动后端并托管前端，缺少构建产物时自动构建 |
| `docker compose up -d` | 使用 Compose 配置的镜像启动容器 |

- `make dev` 和 `make build` 在缺少前端依赖目录时执行 `npm ci`。依赖清单更新后执行 `npm --prefix frontend ci`。
- FastAPI 相关依赖见 `backend/requirements.txt`。Docker 和 CI 同时使用 `backend/requirements.lock` 约束依赖版本。
- 直接运行 Python 不会构建前端。FastAPI 在启动时决定是否挂载静态目录，首次补齐缺失的构建产物后需重启该服务。
- 修改 PDF.js 构建配置时，确保开发环境和生产包均提供 `cmaps`、`standard_fonts`、`wasm`、`iccs` 离线资源。

### 环境配置

- 后端配置优先级为进程环境变量、项目根目录 `.env`、代码默认值。配置示例见 `.env.example`。
- 默认监听 `0.0.0.0:8088`，未设置密码时网络可达设备均可读写。跨域来源通过 `ALLOWED_ORIGINS` 配置，默认仅同源。
- Vite 默认端口为 `5173`，将 `/api` 代理至 `127.0.0.1:${PORT}`。修改 `PORT` 后重启开发进程。
- 直接启动标准库模式时，端口被占用会尝试下一端口。FastAPI 和 `make dev` 需先解决端口冲突。
- Compose 中 `PORT` 控制宿主机端口，容器内固定监听 `0.0.0.0:8088`，持久化挂载 `./data:/app/data`。

### 验证要求

- 前端可使用 `make build` 验证构建，后端可使用 `python3 -m compileall -q backend` 检查编译。
- 接口和服务验证使用 `curl` 等命令行工具，禁止使用浏览器。
- 需要浏览器验证的交互，仅提供手动操作步骤及预期结果。
- 恢复数据、清理附件、调用外部模型及发布镜像均有实际副作用，不作为常规验证步骤。

## 提交与发布

- 更新版本时同时同步 `frontend/package.json` 和 `frontend/package-lock.json` 中的项目版本号，可使用 `npm --prefix frontend version <X.Y.Z> --no-git-tag-version`。
- `CHANGELOG.md` 使用简洁短句概括核心变化，保留必要的升级注意事项。
- 禁止直接执行 `git commit`、`git push` 或创建标签。发布任务在回复中提供建议提交信息及完整的提交、打标签和推送命令，由用户确认后手动执行。
- 推送 `v*` 标签会触发 `.github/workflows/docker-publish.yml` 构建并发布 Docker 镜像。
