/**
 * 甘特图控件的对外类型。
 *
 * 设计参照旧客户端 V0337 / V0339 / V0331 的 SchedulerControl 资源甘特：
 * 左侧资源（产线）列 + 右侧时间轴，一行资源上多条任务条自动分层堆叠。
 * 字段名默认值与旧系统接口一致（ID / StartDate / EndDate / Description），
 * 业务字段两侧同名，不做驼峰改写。
 */
import type { CSSProperties, ReactNode } from 'react';
import type { Gantt, GanttConstructorOptions, TYPES } from '@visactor/vtable-gantt';
import type { ColumnsDefine } from '@visactor/vtable';
import type { AppColumnDef } from '../grid-table/columnBuilder';

/** 时间轴视图档位（对应旧页面「选择视图」里的 时间轴 / 月 / 年，另补了时 / 周） */
export type GanttScale = 'hour' | 'day' | 'week' | 'month' | 'year';

/** 时间轴最细粒度的一列（隐藏回调的判断对象） */
export type GanttTimeColumn = {
    startDate: Date;
    endDate: Date;
    /** 该列的刻度单位：hour / day / week / month / quarter */
    unit: string;
    dateIndex: number;
};

/**
 * 资源行（左侧一行 = 一条产线 / 一台设备 / 一个人）。
 * 传了 groups 就按它的顺序显示，空资源也保留行；不传则按 records 里出现的顺序自动收集。
 */
export type GanttGroup = {
    /** 分组键，与 records 里 groupField 的值对应（数字 / 字符串均可，内部按字符串比对） */
    key: string | number;
    /** 左侧默认列显示的文字；不传时取 groupTitleField 或 key */
    title?: string;
    /** 资源行的完整记录：左侧表格配了 columns 时，列字段从这里取（如 NameDesc） */
    record?: Record<string, unknown>;
};

/** 任务条依赖线（前后置关系），key 对应 rowKey 字段的值 */
export type GanttLink = {
    from: string | number;
    to: string | number;
    /** 默认 finish_to_start（前置结束后后置才能开始） */
    type?: 'finish_to_start' | 'start_to_start' | 'finish_to_finish' | 'start_to_finish';
};

/** 任务条事件回传的基础信息 */
export type GanttBarInfo = {
    /** 任务条对应的业务记录（组件内部的浅拷贝，拖拽改期不会直接改页面数据） */
    record: Record<string, unknown>;
    /** 顶层行下标（分组模式下是资源行下标） */
    index: number;
    /** 组内子任务下标；不分组时没有 */
    subIndex?: number;
    startDate: Date;
    endDate: Date;
    /** 分组模式下任务条所属的资源键 */
    groupKey?: string | number;
};

/** 插入让位时被自动后移的条（insertShift 模式，松手时回传） */
export type GanttShiftedBar = {
    record: Record<string, unknown>;
    oldStartDate: Date;
    oldEndDate: Date;
    startDate: Date;
    endDate: Date;
};

/** 拖拽移动结束（跨资源行拖动时 from / to 资源键都会给） */
export type GanttBarMoveInfo = GanttBarInfo & {
    oldStartDate: Date;
    oldEndDate: Date;
    fromGroupKey?: string | number;
    toGroupKey?: string | number;
    /** insertShift：为让位自动后移的条，页面需一并落库 */
    shifted?: GanttShiftedBar[];
};

/** 拖拽左右边缘改期结束 */
export type GanttBarResizeInfo = GanttBarInfo & {
    oldStartDate: Date;
    oldEndDate: Date;
};

/** 拖动进度手柄结束（progress 为 0-100） */
export type GanttProgressChangeInfo = GanttBarInfo & {
    progress: number;
    oldProgress: number;
};

/**
 * 右键菜单项。与 GridTable 的菜单语义一致：key 区分动作，
 * 点击统一走 onMenuClick(menuKey, info)，不在菜单项里挂回调。
 */
export type GanttMenuItem = {
    key: string;
    label: ReactNode;
    icon?: ReactNode;
    disabled?: boolean;
    danger?: boolean;
    /** 在这一项前面画分隔线（对应旧页面 LinksPersistInfo 的 BeginGroup） */
    dividerBefore?: boolean;
};

/** 组件对外暴露的方法（ref 拿到） */
export type GanttChartApi = {
    /** 底层 Gantt 实例：高级场景直接调原生 API（加 markLine、依赖线等） */
    getGantt: () => Gantt | null;
    /** 横向滚动到指定日期（居中显示） */
    scrollToDate: (date: Date | string) => void;
    /** 横向滚动到今天（居中显示） */
    scrollToToday: () => void;
    /** 容器从隐藏变可见等场景下手动重算布局 */
    refresh: () => void;
    /** 当前渲染中的业务记录（分组模式下已摊平；若开着 autoArrange，拿到的是整理后的副本） */
    getRecords: () => Record<string, unknown>[];
    /**
     * 一次性整理并返回结果（不改页面数据）：页面拿到后自行 setRecords 落库。
     * compact=true（默认）压紧清空档；compact=false 只解决重叠、保留空档。
     */
    arrange: (options?: { compact?: boolean }) => Record<string, unknown>[];
};

export type GanttChartProps = {
    /** 平铺的业务记录（一行一条计划 / 任务），组件负责按 groupField 归组 */
    records: Record<string, unknown>[];
    /** 主键字段，默认 'ID'；依赖线按它定位任务条 */
    rowKey?: string;
    /** 开始日期字段，默认 'StartDate' */
    startField?: string;
    /** 结束日期字段，默认 'EndDate' */
    endField?: string;
    /** 任务条文字字段，默认 'Description' */
    textField?: string;
    /**
     * 任务条文字自定义：优先于 textField，返回字符串（画布文字）。
     * 超长会按条宽裁剪，完整内容可放 tooltip。需要按状态/多字段拼接时用这个。
     */
    barText?: (record: Record<string, unknown>) => string;
    /** 进度字段（0-100）；不传则不画进度 */
    progressField?: string;
    /** 资源分组字段（如 'WorkLineID'）；不传则一条记录一行 */
    groupField?: string;
    /** 资源行清单（顺序即显示顺序，空资源也保留）；不传按 records 自动收集 */
    groups?: GanttGroup[];
    /** 自动收集资源时，从记录的这个字段取资源名（如 'NameDesc'） */
    groupTitleField?: string;
    /** 左侧默认单列的表头文字，默认 '名称' */
    groupTitle?: string;
    /** 左侧表格列定义：与 GridTable 同一套写法（AppColumnDef 或原生 ColumnsDefine） */
    columns?: AppColumnDef[] | ColumnsDefine;
    /** 左侧表格宽度；默认 'auto'（按列宽之和反算，与主画布自动对齐）。给数字时最后一列补足到该宽度 */
    taskTableWidth?: number | 'auto';
    /** 受控视图档位；不传则组件内部维护（配合 defaultScale） */
    scale?: GanttScale;
    /** 初始视图档位，默认 'day' */
    defaultScale?: GanttScale;
    onScaleChange?: (scale: GanttScale) => void;
    /** 顶部工具条（视图切换 + 缩放 + 今天），默认 true */
    toolbar?: boolean;
    /** 工具条右侧追加内容（页面自己的开关 / 按钮） */
    toolbarExtra?: ReactNode;
    /** 工具条上的缩放滑杆，默认 true */
    zoomable?: boolean;
    /** 固定时间轴范围（'YYYY-MM-DD'）；不传按数据自动算（含今天，两侧留白） */
    minDate?: string;
    maxDate?: string;
    /**
     * 任务条颜色。默认按资源行序号循环取色板（对应旧页面资源色卡）；
     * 按状态着色时传回调，如 V0339 的 Status：0 正常 / 1 超出计划结束 / 2 警告 / 3 占用。
     */
    barColor?: string | ((record: Record<string, unknown>, groupIndex: number) => string);
    /** 任务条高度（像素）；默认行高的 3/4 */
    barHeight?: number;
    /** 行高（像素），默认 40；分组模式下一行资源的高度 = 层数 × 行高 */
    rowHeight?: number;
    /** 允许拖拽移动任务条（可跨资源行），默认 false（与旧页面一致） */
    moveable?: boolean | ((record: Record<string, unknown>) => boolean);
    /**
     * 拖拽插入让位：移动中鼠标悬停到目标条上时，目标条及其后续条后移一个被拖条时长做预览，
     * 被拖条跟手不吸附；松手才通过 onBarMove.shifted 回传真实改期。
     */
    insertShift?: boolean;
    /** 锁定字段：记录该字段为真时禁止移动/拉伸/进度调整，右上角显示锁标识。默认 'Locked' */
    lockField?: string;
    /** 点击锁标识（解锁）时回调，页面更新记录字段并重新传入 */
    onLockChange?: (record: Record<string, unknown>, locked: boolean) => void;
    /** 只允许单行：资源内按开始时间排序，重叠顺延到前一条结束后（保留空档；隐藏时段自动跳过）。 */
    singleRow?: boolean;
    /** 自动整理：单行并压紧，清除中间空白（隐藏时段自动跳过）。优先级高于 singleRow。 */
    autoArrange?: boolean;
    /** 允许拖拽左右边缘改期，默认 false；[左, 右] 可分别控制 */
    resizable?:
        | boolean
        | [boolean, boolean]
        | ((record: Record<string, unknown>) => boolean | [boolean, boolean]);
    /** 允许拖动进度手柄，默认 false */
    progressAdjustable?: boolean;
    /** 任务条依赖线 */
    links?: GanttLink[];
    /** 隐藏周末列（仅 day 视图生效） */
    hideWeekend?: boolean;
    /**
     * 逐列隐藏回调：返回 true 的时间列被压缩掉（表头 / 网格 / 任务条 / 滚动范围一起跳过），
     * 用来隐藏凌晨、午休、周末等任意时段，需求变化时只改回调。
     * 传了 hideColumn 时 hideWeekend 不再生效（周末逻辑请写进回调）。
     * 回调引用变化会触发重绘，页面请用 useCallback 稳定引用。
     */
    hideColumn?: (column: GanttTimeColumn) => boolean;
    /** 今天标记线（红色竖线 + 今天标签），默认 true */
    showToday?: boolean;
    /** 悬停详情卡：默认显示文字 + 起止日期 + 进度；传函数自定义内容；false 关闭 */
    tooltip?: false | ((record: Record<string, unknown>) => ReactNode);
    /** 右键菜单：返回菜单项数组；返回 undefined / 空数组则不弹 */
    contextMenu?: (
        record: Record<string, unknown>,
        info: GanttBarInfo,
    ) => GanttMenuItem[] | undefined;
    /** 菜单项点击（key = GanttMenuItem.key） */
    onMenuClick?: (menuKey: string, info: GanttBarInfo) => void;
    onBarClick?: (info: GanttBarInfo) => void;
    /** 拖拽移动结束：页面在这里落库并更新自己的 records（组件不直接改页面数据） */
    onBarMove?: (info: GanttBarMoveInfo) => void;
    /** 拖拽改期结束：同上 */
    onBarResize?: (info: GanttBarResizeInfo) => void;
    onProgressChange?: (info: GanttProgressChangeInfo) => void;
    loading?: boolean;
    loadingTip?: string;
    className?: string;
    style?: CSSProperties;
    /**
     * 高级逃生口：原生 Gantt 配置，按顶层键浅合并（taskBar / taskListTable / timelineHeader
     * 合并到二级）。records、分组方式、时间刻度与列宽由组件管理，传了也会被覆盖。
     */
    ganttOptions?: Partial<Omit<GanttConstructorOptions, 'records'>>;
    /** 实例创建完成（StrictMode 下会触发两次，拿最新一次即可） */
    onReady?: (gantt: Gantt) => void;
};

/** 内部使用：时间刻度预设（scales.ts） */
export type GanttScalePreset = {
    colWidth: number;
    zoomRange: [number, number];
    gridUnit: 'hour' | 'day' | 'week' | 'month' | 'quarter';
    scales: TYPES.ITimelineScale[];
};
