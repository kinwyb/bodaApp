# AGENTS.md

本文件是给在本仓库（bodaWay）工作的编码 agent 的执行说明。

项目总览看 `README.md`；本文件只写执行约束、代码分层、复用规则和验证方式。
目标是：改动小、行为可验证、与现有代码一致，不重复造轮子。

## 0. 项目速览

- 前端是 React 19 + antd 6 + Vite 8 + TypeScript；桌面壳是 Go/MyGo，工程根在 `app/`。
- 包管理用 npm（仓库有 `package-lock.json`）。开发默认走 mock：`npm run dev`。
- 业务页面按 View 组织：`src/pages/views/V0017/V0185/index.tsx` 对应 View `V0017_V0185`，由 `src/pages/registry.ts` 自动注册；没有单独实现的菜单回退到通用列表页 `ViewPage`。
- 一个页面的典型组成是：页面 `index.tsx`、命令条 `command/`、表格或表单控件、界面桥 `bridged.ts`。
- 界面桥是本项目的核心能力：Agent 通过它看见并操作当前页面。页面要支持 Agent 操作时，必须有 `bridged.ts`。
- 多语言以中文原文作为 source key，按页面 View code 覆盖；机器标识（字段名、View、action id）不翻译。

## 1. 运行协议

- 用户给出明确任务后直接执行，不逐文件询问“是否继续”。实现、检查、修复、再检查，一次做完。
- 只在两种情况下停下来：遇到无法自动定位的阻塞错误；任务已完整实现并通过验证。
- 开始前先读相关代码和文档，不要凭文件名猜结构。改页面先读 `index.tsx`、`columns.ts`、`command/`、`models/`、`bridged.ts`。
- 可以运行测试、类型检查、lint、构建来验证自己的改动，不需要额外确认。
- 工作区可能有用户未提交的改动。不要回滚、覆盖或格式化与你任务无关的文件。
- 不用破坏性命令（`git reset --hard`、`git checkout --`、`rm -rf` 等），除非用户明确要求。
- 手工编辑用 `apply_patch`；格式化或批量机械改写可以用工具命令。

## 2. 最高优先级：先复用，再新增

这是本仓库最容易出问题的地方。新增任何函数、类型、常量、组件、hook 之前，必须先做一次复用审计。

### 2.1 强制复用审计

1. 按“名字 + 同义词”搜索已有实现：

   ```bash
   rg -n "export (async )?(function|const|type|interface|class) <Name>" src
   rg -n "<关键词>" src/utils src/services src/api src/components src/pages/agent/ui-bridge
   ```

2. 检查统一出口是否已经导出：

   ```bash
   rg -n "export" src/utils/index.ts src/api/index.ts src/services/index.ts
   ```

3. 读已有实现的语义和边界，不要只看函数名。重点确认空值、`0` / `false`、日期、数字字符串、异步失败这几种情况。
4. 能直接导入就导入；语义接近但少一个能力时，优先给已有函数加可选参数；确实没有可复用实现时才新增。

禁止：

- 复制粘贴已有函数后再改个名字。
- 包一层同义函数（例如已有 `formatDateTime`，又写 `formatTimeText` 调它）。
- 在页面里重复实现 `toNumber`、判空、日期格式化、对象稳定序列化、错误归一。
- 把 `columns`、`CommandItem`、字段映射、权限判断抄一份到 `bridged.ts` 或弹窗里。
- 为单个页面修改公共组件的默认行为。先优先用参数或页面内组合解决。

### 2.2 已有的公共能力，优先使用

| 领域 | 位置 | 常用导出 |
| --- | --- | --- |
| 通用纯函数 | `@/utils` | `isBlank` / `isBlankFields` / `isBlankExcept`、`toNumberOrZero` / `toNumberOrNull`、`toStringOrEmpty`、`stableStringify`、`formatDate` / `formatDateTime` / `toDayjs`、`formatPercent` / `formatFileSize`、`APP_ENV` / `isDebugEnv` / `pickByEnv` |
| 接口请求 | `@/api` | `request` / `http`、`ApiError`、`ErrorMessage`、`parseData`，以及各业务 `xxxApi` |
| 业务规则 | `@/services` | 权限菜单过滤与 View 解析：`applyMenuPermission`、`filterAvailableMenuTree`、`splitViewPath` 等 |
| 表格 | `@/components/grid-table` | `GridTable`、`FilterTable`、`TableFilter`、类型 |
| 表格辅助函数 | `@/components/grid-table/columnBuilder` 等子路径 | `buildColumns`、`toMenuIcon`、`registerAntdEditors` |
| 命令条 | `@/components/commands` | `CommandContext`、`CommandFactory`、`useCommands`、`useCommandGroups` |
| 命令项类型 | `@/components/CommandBar` | `CommandItem`、`CommandBar` |
| 界面桥 | `@/pages/agent/ui-bridge` | `useUIBridgeHost`、`useUIBridgeDialog`、`createTableBridge`、`createFormWriter`、`createDialogFormBridge`、`createDialogRowsBridge` |
| 多语言 | `@/i18n` | `createPageTranslator`、`usePageI18n`、`useLocale`、`t` |
| 页签与跳转 | `@/store/tabs` | `useTabs().openView(view, params?, options?)` |
| 页签标题 | `@/store/tab-title-context` | `usePageTitle`、`useTabTitle` |
| 权限 | `@/store/permission-context` | `usePermission` |
| 公共组件 | `@/components/*` | `PageBreadcrumb`、`QuickSelectModal`、`RegisterInputModal`、`Permission` / `AuthButton` |

### 2.3 新函数应该放哪里

| 性质 | 位置 | 判断标准 |
| --- | --- | --- |
| 与业务无关的纯函数 | `src/utils/*.ts`，并从 `src/utils/index.ts` 导出 | 换个项目也能原样用；数字、字符串、日期、判空、环境判断 |
| 后端接口与 DTO | `src/api/modules/*`、`src/api/schemas/*` | 依赖 URL、请求方法、后端字段结构；统一走 `request` / `http` |
| 跨页面业务规则 | `src/services/*` | 依赖领域模型，但不直接发请求；例如权限、组织、业务计算 |
| 通用 UI | `src/components/*` | 至少两个页面会用，或已经是公共控件的组成能力 |
| 界面桥能力 | `src/pages/agent/ui-bridge/*` | 多个页面桥都会用到的快照、回执、字段写入、行读写逻辑 |
| 单页面私有逻辑 | 页面目录内的 `.ts` / `models/` | 只服务一个 View；不得被其他页面跨目录直接 import |

同一个小工具第二次出现在另一个页面时就要考虑上移，不要等第三次。页面目录不是私有代码的永久仓库。

### 2.4 已知容易重复的地方

- 日期格式化：用 `@/utils` 的 `formatDate` / `formatDateTime` / `toDayjs`，不要在每个页面里用 dayjs 重新拼格式。
- 数字和字符串归一：用 `toNumberOrZero` / `toNumberOrNull` / `toStringOrEmpty`；`Number(v) ?? 0` 是错误写法，失败时得到 `NaN`。
- 判空：用 `isBlank` 系列，不要用 `!value`，因为 `0` 和 `false` 不是空。
- 布尔取值：模型或后端可能给 `"true"` / `1`；需要统一转换时先搜 `toFlag` 一类实现，出现多处就上移到 `@/utils`。
- 桥里的对象参数解析：多处 `bridged.ts` 有 `parseValues`；新增前先搜，若第三个页面还要复制，提升到 `ui-bridge` 公共层。
- 表格列：列定义只维护在 `columns.ts`；`GridTable` 会自动 `buildColumns`，不要再包一层。
- 命令动作：`CommandItem` 是唯一来源；桥的 `actions` 从页面命令派生，不要另写一份。
- 接口错误：用 `ErrorMessage` / `ApiError`，不要在每个页面自己拼 `error.response?.data?.message`。
- i18n 通用词：`新增` / `查询` / `编辑` / `删除` / `保存` / `取消` / `刷新` / `确认` / `关闭`，以及 `状态` / `日期` / `创建人` / `备注` 这类通用字段，只放 `src/i18n/locales/*/common.ts`。页面 locale 文件只保留本页特有文案，不要再覆盖 common 已有的 key。

## 3. 分层与目录

```text
src/
├── api/          HTTP 封装、业务接口、生成的 schema
├── services/     跨页面领域逻辑（不直接发请求）
├── utils/        可移植纯函数
├── store/        登录、权限、页签、组织等全局状态
├── components/   公共组件：命令条、表格、弹窗、快捷选择
├── i18n/         locale、菜单资源、页面翻译、语言切换
├── layouts/      MainLayout / WorkbenchLayout
└── pages/
    ├── registry.ts   按 View 自动注册页面
    ├── agent/        Agent 协议、传输、聊天、界面桥
    └── views/        业务页面，目录层级拼成 View
```

硬边界：

- `api` 只封装请求和响应，不放业务规则。
- `services` 不直接发请求，请求一律走 `@/api`。
- `utils` 不放业务字段名和业务规则。
- 业务页面只改自己目录；需要公共能力时先找现成实现，再考虑上移。
- 页面目录 `V0017/V0185` 对应 View `V0017_V0185`，由 `src/pages/registry.ts` 自动注册，不需要手工登记。

## 4. 业务页面约定

标准页面目录：

```text
src/pages/views/V0017/V0185/
├── index.tsx          页面组件，default export
├── columns.ts         表格列定义（只有一份）
├── command/           命令条：types + 每个命令一个文件 + index.ts
├── models/            弹窗、明细表、复杂子控件
├── bridged.ts         界面桥声明（要接 Agent 时必须有）
└── description.md     由 bridged.ts 的 guide.summary 自动生成，不手改
```

页面入口：

```tsx
const XxxPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    // ...
};

export default XxxPage;
```

- 面包屑用 `PageBreadcrumb`。
- 页面内跳转只用 `useTabs().openView(...)`，不要直接操作 react-router。
- `params` 是首次挂载的初始值；参数变化会重新挂载页面，不需要写监听。
- 页签标题需要随数据变化时用 `usePageTitle(...)`。

### 4.1 命令条

- 按钮逻辑放 `command/xxx.tsx`，一个命令一个文件；`command/index.ts` 只负责顺序、分组和 hook。
- 页面只组装 `CommandContext`，不把按钮逻辑堆进 `index.tsx`。
- 命令工厂是纯函数，不调 hook、不直接读页面 state，只读 context。
- 通用能力只有 `message` / `modal` / `tableRef`；页面业务依赖写进页面自己的 `TExtra`。
- 新增、删除、刷新这类命令优先复用 `CommandBar` 与 `useCommandGroups` 的现有模式，不要手写一排 antd Button。

### 4.2 表格

- 主表用 `GridTable`，带筛选区的列表页用 `FilterTable`。
- 列定义放 `columns.ts`，用 `AppColumnDef[]` 或原生 `ColumnsDefine`，不要在数组里混用两种写法。
- `GridTable` 收到 `AppColumnDef[]` 会自动 `buildColumns`；只有确实需要预先转换时才手动调用。
- 表格辅助函数从子路径导入，例如：

  ```ts
  import {buildColumns} from '@/components/grid-table/columnBuilder';
  import {toMenuIcon} from '@/components/grid-table/menuIcon';
  ```

- 可编辑表格先读 `docs/表格编辑器用法.md`，优先注册具名编辑器，不要为每种单元格手写一套输入控件。

### 4.3 弹窗

- 弹窗自己管理自己的字段、锁、提交和桥声明，不要全部堆回页面 `index.tsx`。
- 普通表单弹窗优先用 `createDialogFormBridge`；表格 / 明细弹窗优先用 `createDialogRowsBridge`。
- 只有上传、穿梭框、逐行按钮等通用模型表达不了的交互，才手写 `UIDialogHost`。
- 页面级弹窗容器沿用现有 `Modal` 用法；工作台已经把弹窗宽度和遮罩处理好了，不要额外写 `getContainer` 或 `maxWidth`。

## 5. 界面桥（UI Bridge）

只要页面需要被 Agent 看见或操作，页面目录下必须有 `bridged.ts`。这个文件存在本身就是“已接入”的标记。

接桥或审查桥时，先读并遵循 `docs/skills/ui-bridge-generation/SKILL.md`，按其中要求读取对应 references。

核心约束：

- `bridged.ts` 只放常量与纯函数，不导出组件，不调 React hook。
- 页面传 `read: () => context` 或 getter，让桥在被调用那一刻读取最新状态；不要在创建桥时复制 state。
- 快照是目录，不是数据。表格只给 `name` / `rowKey` / `columns` / `total` / 排序 / 筛选 / 选中；行数据按需用 `data.page` 或 `data.row` 取。
- 表格读写优先用 `createTableBridge`，表单写入优先用 `createFormWriter`，弹窗优先用通用弹窗桥。
- `actions` 从页面 `CommandItem` 派生，`handlers` 调命令自己的入口；不要复制平行动作表。
- 只弹确认框的命令要标 `waitConfirm`；支持分身审批时同时提供 `execute` 和 `describeApproval`。
- `guide.summary` 是菜单描述的唯一来源。`description.md` 由 `npm run menu:descriptions` 生成，不要手改。
- 判某个 View 是否接入桥时用 `resolveViewPath`，不要按“任意祖先有 bridged.ts”判断。

页面装配保持三段式：

```tsx
const bridgeContext = useMemo<XxxBridgeContext>(() => ({view, ...readers}), [deps]);
const bridge = useMemo(() => createXxxBridge(() => bridgeContext), [bridgeContext]);
useUIBridgeHost(view, bridge);
```

交付前跑结构审计：

```bash
node docs/skills/ui-bridge-generation/scripts/audit_bridge.mjs V0017_V0185
```

## 6. 代码约定与常见坑

- 组件文件（`index.tsx`、`models/*.tsx`）默认只导出组件。纯函数、hook、类型放 `.ts`；`command/*.tsx` 的命令工厂是仓库既有约定，按现有目录写法执行。
- 项目启用了 `verbatimModuleSyntax`，类型导入必须写 `import type`。
- 项目启用了 `noUnusedLocals` / `noUnusedParameters`，改完删掉未使用的导入和参数。
- 业务 DTO 用 `type` 不用 `interface`：表格 records 常是 `Record<string, unknown>`，interface 没有隐式字符串索引签名。
- 环境判断统一用 `@/utils/env` 的 `APP_ENV` / `isDebugEnv` / `pickByEnv`，不要散落读 `import.meta.env.DEV`。
- 提示和确认框用 antd `App.useApp()` 的 `message` / `modal`，不要用静态方法，保证主题和上下文一致。
- dev 下 effect 执行两次是 `StrictMode`，不是 bug。需要防重复请求时返回 cleanup，不要用 `useRef` 把 effect 关掉。
- 权限匹配用 `ViewID`，不能用 `MenuID`；按钮权限优先复用现有 `Permission` / `AuthButton` 和菜单权限逻辑。
- 新增可见文案要接 i18n：页面内保持同一种模式（既有页面常用模块级 `createPageTranslator(view)`，新页面可按 `docs/多语言架构与使用.md` 用 `usePageI18n(view)`）；字段名、`action.id`、View、后端业务值不翻译。
- 生成文件不要手改：`src/api/schemas` 下由 `npm run gen:api` 生成的文件保持生成状态；文件头明确说明“手写”的除外。
- 注释用中文，只在非显然处写“为什么”，不复述代码在做什么。
- 默认 ASCII；文件已有中文时保持原字符集。不要为了风格统一去格式化无关文件。
- 保持现有导入风格和命名风格；不要顺手重排整个文件。

## 7. 验证清单

按改动范围选择，能跑的都跑：

| 改动 | 命令 |
| --- | --- |
| 任意 TS/TSX 改动 | `npx tsc -b` |
| 本次修改的文件 | `npx oxlint src/path/to/changed.tsx` |
| 改了 `bridged.ts` | `node docs/skills/ui-bridge-generation/scripts/audit_bridge.mjs V0017_V0185` |
| 改了 `guide.summary` | `npm run menu:descriptions:check` |
| 改了页面文案或 locale | `npm run i18n:check` |
| 改了纯函数、协议、解析、桥逻辑 | `npm test`，必要时直接跑对应测试文件 |
| 准备交付 / 影响构建 | `npm run build` |
| 需要人工看界面 | `npm run dev`（默认 mock），确认页面能打开且关键交互不报错 |

测试说明：

- `npm test` 只运行 `package.json` 里列出的测试文件。新增测试文件要同步加进 `scripts.test`，或用 `node --test --experimental-strip-types src/path/to/foo.test.ts` 单独运行。
- Node 的类型剥离要求只导入类型时写 `import type`，否则运行时会尝试加载不存在的值。

## 8. 按任务读文档

| 任务 | 必读 |
| --- | --- |
| 理解整体架构 | `README.md` |
| 页面跳转、多页签、标题 | `docs/页面跳转与传参.md` |
| 命令条 | `docs/命令条用法.md` |
| 表格列定义 | `docs/表格列定义用法.md` |
| 表格编辑器 | `docs/表格编辑器用法.md` |
| 甘特图 | `docs/甘特图用法.md` |
| 界面桥 | `docs/skills/ui-bridge-generation/SKILL.md` |
| 分身模式动作审批 | `docs/分身模式界面动作审批.md` |
| 权限 | `docs/权限模块代码路径.md`、`docs/组织切换与菜单过滤.md` |
| 多语言 | `docs/多语言架构与使用.md` |
| API schema 生成 | `docs/API-Schema生成.md` |
| 桌面打包 | `docs/桌面应用打包.md` |
| 登录 SSO | `docs/统一登录SSO.md` |
| VTable 问题 | 使用 `vtable-development-assistant` 或 `vtable-browser-debugger-assistant` skill（若当前会话可用） |
| C# 旧客户端迁移 | 使用 `csharp-to-react` skill（若当前会话可用） |

## 9. 完成标准

一次任务结束前确认：

1. 没有新增与现有实现重复的函数、类型或组件。
2. 改动只落在任务需要的模块和页面目录内。
3. 类型检查通过；相关 lint、测试、桥审计、i18n 检查按上表执行。
4. `description.md`、生成的 schema 等生成物没有被手改。
5. 最终回复说明改了什么、验证了什么、还有哪些没验证；不要只说“已完成”。
