/**
 * GanttChart：基于 @visactor/vtable-gantt 的便捷甘特图控件。
 *
 * 展示形态对照旧客户端 V0337 / V0339 / V0331（DevExpress SchedulerControl 资源甘特）：
 * 左侧资源（产线）列 + 右侧时间轴；一行资源上多条任务条按 Sub_Tasks_Arrange 自动分层，
 * 重叠的计划各占一层、行高自动撑开 —— 与旧页面 CellsAutoHeight 的堆叠观感一致。
 *
 * 组件负责：平铺记录归组、时间范围计算、视图档位 / 缩放 / 今天工具条、悬停详情卡、
 * 右键菜单（antd Dropdown）、拖拽 / 改期 / 进度回调。业务动作（删除 / 拆分 / 派单）
 * 由页面通过 contextMenu + onMenuClick 接入，与 GridTable 的菜单语义一致。
 *
 * 生命周期与 GridTable 同一套约定：ResizeObserver + disposed 挡板、卸载 release、
 * 数据同步放 useLayoutEffect（遮罩消失与数据上屏同帧）。
 *
 * 模块分工（按功能拆，改哪块看哪块）：
 *   Toolbar.tsx  顶部工具条（视图/缩放/今天）
 *   Overlays.tsx 悬停详情卡 + 右键菜单
 *   drag.ts      底层拖拽守卫（超宽条惯性/时间模式/逐列隐藏）+ 插入让位预览
 *   events.ts    原生事件 → 对外回调（含移动改期去重、跨组/插入提交）
 *   records.ts   平铺记录 → 半开区间泳道行、时间范围计算
 *   scales.ts    时/日/周/月/年刻度预设
 *   theme.ts     配色、今天线、网格/边框视觉常量
 *   types.ts     对外 props / 回调 / ref 类型
 * 本文件按注释分区：① 配置组装 ② 建表与底层守卫 ③ 拖拽插入让位 ④ 事件绑定
 * ⑤ 数据/配置同步 ⑥ ref 暴露 ⑦ 渲染拼装。
 */
import {
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { Spin } from 'antd';
import { Gantt, TYPES } from '@visactor/vtable-gantt';
import type { GanttConstructorOptions } from '@visactor/vtable-gantt';
import type { ColumnsDefine } from '@visactor/vtable';
import dayjs from 'dayjs';
import { usePageI18n } from '@/i18n/context';
import { localizeNativeColumns, normalizeColumns } from '../grid-table/columnBuilder';
import { THEME } from '../grid-table/theme';
import { buildGanttRecords, computeDateRange, GANTT_BAR_TEXT_FIELD, GANTT_TITLE_FIELD } from './records';
import type { BuiltGanttRecords } from './records';
import { getScalePreset } from './scales';
import { GanttToolbar } from './Toolbar';
import { GanttContextMenu, GanttTooltip } from './Overlays';
import { GanttLockBadges } from './LockBadges';
import { applyResizeArrows, createInsertion, installDragGuards } from './drag';
import { bindGanttEvents } from './events';
import { defaultBarColor, FRAME_STYLE, GRID_STYLE, TIMELINE_HEADER_STYLE, todayMarkLine } from './theme';
import type {
    GanttBarInfo,
    GanttChartApi,
    GanttChartProps,
    GanttMenuItem,
    GanttScale,
} from './types';

const LINK_TYPES = {
    finish_to_start: TYPES.DependencyType.FinishToStart,
    start_to_start: TYPES.DependencyType.StartToStart,
    finish_to_finish: TYPES.DependencyType.FinishToFinish,
    start_to_finish: TYPES.DependencyType.StartToFinish,
} as const;

type TooltipState = { x: number; y: number; record: Record<string, unknown> };
type MenuState = { x: number; y: number; info: GanttBarInfo; items: GanttMenuItem[] };
type BuiltRef = BuiltGanttRecords & { range: { minDate: string; maxDate: string } };

export const GanttChart = forwardRef<GanttChartApi, GanttChartProps>(function GanttChart(props, ref) {
    const {
        records,
        rowKey = 'ID',
        startField = 'StartDate',
        endField = 'EndDate',
        textField = 'Description',
        barText,
        progressField,
        groupField,
        groups,
        groupTitleField,
        groupTitle,
        columns,
        taskTableWidth = 'auto',
        defaultScale = 'day',
        toolbar = true,
        toolbarExtra,
        zoomable = true,
        minDate,
        maxDate,
        barHeight,
        rowHeight = 40,
        links,
        hideWeekend,
        hideColumn,
        showToday = true,
        loading,
        loadingTip = '数据加载中…',
        className,
        style,
        ganttOptions,
    } = props;

    const { locale, t } = usePageI18n();
    const containerRef = useRef<HTMLDivElement>(null);
    const ganttRef = useRef<Gantt | null>(null);
    const propsRef = useRef(props);
    const tRef = useRef(t);
    const localeRef = useRef(locale);

    const [innerScale, setInnerScale] = useState<GanttScale>(defaultScale);
    const scale = props.scale ?? innerScale;
    const scaleRef = useRef(scale);
    const [colWidth, setColWidth] = useState(() => getScalePreset(defaultScale, locale).colWidth);
    const colWidthRef = useRef(colWidth);

    const [tooltip, setTooltip] = useState<TooltipState | null>(null);
    const [menu, setMenu] = useState<MenuState | null>(null);
    // 拖拽移动改期时底层会连发 change_date_range + move_end_task_bar：
    // resize 回调延后一个微任务落地，同一 tick 内收到 move 就取消，避免页面收两次
    const pendingResizeRef = useRef<GanttBarInfo | null>(null);

    // 归组与范围在渲染期算好：建表 effect 与同步 effect 读同一份，不会各算各的
    const built = useMemo(
        () =>
            buildGanttRecords({
                records,
                rowKey,
                startField,
                endField,
                groupField,
                groups,
                groupTitleField,
                barText: props.barText,
                scale,
                hideColumn: props.hideColumn,
                singleRow: props.singleRow,
                autoArrange: props.autoArrange,
                lockField: props.lockField,
                translate: t,
            }),
        [
            records,
            rowKey,
            startField,
            endField,
            groupField,
            groups,
            groupTitleField,
            props.barText,
            scale,
            props.hideColumn,
            props.singleRow,
            props.autoArrange,
            props.lockField,
            t,
        ],
    );
    const range = useMemo(
        () => computeDateRange({ records, startField, endField, minDate, maxDate, scale }),
        [records, startField, endField, minDate, maxDate, scale],
    );
    const builtRef = useRef<BuiltRef>({ ...built, range });

    // 视图档位变化（含受控）时列宽回到该档默认值：渲染期推导，避免 effect 里 setState
    const [prevScale, setPrevScale] = useState(scale);
    if (scale !== prevScale) {
        setPrevScale(scale);
        setColWidth(getScalePreset(scale, locale).colWidth);
    }

    // ref 同步统一放这里，且声明在建表 / 同步 effect 之前：同一轮 commit 里它们先落地
    useLayoutEffect(() => {
        propsRef.current = props;
        scaleRef.current = scale;
        colWidthRef.current = colWidth;
        tRef.current = t;
        localeRef.current = locale;
        builtRef.current = { ...built, range };
    });

    /** 组装原生配置：全部经 ref 读最新值，函数引用恒定，建表 effect 只跑一次 */
    // ① 配置组装：原生选项（列/主题/任务条/刻度/依赖线）都在这里，改视觉/行为先看这段
    const buildOptions = useCallback((): GanttConstructorOptions => {
        const p = propsRef.current;
        const { records: builtRecords, groupIndexOf, range: dateRange } = builtRef.current;
        const translate = tRef.current;
        const preset = getScalePreset(scaleRef.current, localeRef.current);
        const extra: Partial<Omit<GanttConstructorOptions, 'records'>> = p.ganttOptions ?? {};
        const start = p.startField ?? 'StartDate';
        const end = p.endField ?? 'EndDate';
        const text = p.textField ?? 'Description';
        const progress = p.progressField;

        const defaultColumns: ColumnsDefine = [
            {
                field: p.groupField ? GANTT_TITLE_FIELD : text,
                title: translate(p.groupTitle ?? '名称'),
            },
        ];
        // Gantt 内部会改列对象（最后一列禁拖宽、关 tree），必须给克隆，别污染页面的 COLUMNS
        const freshColumns = localizeNativeColumns(
            normalizeColumns(p.columns ?? defaultColumns, translate),
            translate,
        ).map((column) => ({
            ...column,
        }));
        // 资源名在多条泳道行里重复，首列纵向合并同名行，视觉上回到「一条产线一行」
        if (p.groupField && freshColumns[0]) {
            (freshColumns[0] as Record<string, unknown>).mergeCell = true;
        }
        // 左侧表格的实际宽度 = 列宽之和，而主画布按 taskTableWidth 定位：
        // 显式给宽度时把最后一列补足到 taskTableWidth，两者才不会差出一条空白缝
        const tableWidth = p.taskTableWidth ?? 'auto';
        if (typeof tableWidth === 'number' && freshColumns.length) {
            const others = freshColumns
                .slice(0, -1)
                .reduce((sum, column) => sum + (Number(column.width) || 100), 0);
            freshColumns[freshColumns.length - 1].width = Math.max(
                20,
                tableWidth - 1 - others,
            );
        }

        const resolveBarColor = (record: Record<string, unknown>): string => {
            const groupIndex = groupIndexOf(record);
            if (typeof p.barColor === 'function') return p.barColor(record, groupIndex);
            if (typeof p.barColor === 'string') return p.barColor;
            return defaultBarColor(groupIndex < 0 ? 0 : groupIndex);
        };

        return {
            ...extra,
            records: builtRecords,
            taskKeyField: p.rowKey ?? 'ID',
            tasksShowMode: p.groupField
                ? TYPES.TasksShowMode.Sub_Tasks_Inline
                : TYPES.TasksShowMode.Tasks_Separate,
            rowHeight: p.rowHeight ?? 40,
            minDate: dateRange.minDate,
            maxDate: dateRange.maxDate,
            overscrollBehavior: 'none',
            underlayBackgroundColor: '#ffffff',
            scrollStyle: { barToSide: true },
            eventOptions: { preventDefaultContextMenu: true },
            grid: {
                ...GRID_STYLE,
                verticalLineDependenceOnTimeScale: preset.gridUnit,
                ...extra.grid,
            },
            frame: { ...FRAME_STYLE, ...extra.frame },
            timelineHeader: {
                ...TIMELINE_HEADER_STYLE,
                ...extra.timelineHeader,
                colWidth: colWidthRef.current,
                scales: preset.scales,
                // 有通用逐列隐藏回调时不再走底层的周末开关，避免两套隐藏叠加
                hideWeekend: p.hideColumn ? false : p.hideWeekend,
            },
            markLine:
                p.showToday === false ? extra.markLine : [todayMarkLine(translate('今天'))],
            dependency: p.links?.length
                ? {
                      links: p.links.map((link) => ({
                          type: LINK_TYPES[link.type ?? 'finish_to_start'],
                          linkedFromTaskKey: link.from,
                          linkedToTaskKey: link.to,
                      })),
                      linkLineStyle: { lineColor: '#8c8c8c', lineWidth: 1 },
                      linkCreatable: false,
                      linkSelectable: false,
                      linkDeletable: false,
                  }
                : extra.dependency,
            taskBar: {
                ...extra.taskBar,
                startDateField: start,
                endDateField: end,
                ...(progress ? { progressField: progress } : {}),
                // 条文字：barText 回调写进隐藏字段；否则按 {字段} 模板/裸字段名
                labelText: p.barText
                    ? `{${GANTT_BAR_TEXT_FIELD}}`
                    : text.includes('{')
                      ? text
                      : `{${text}}`,
                labelTextStyle: {
                    fontSize: 12,
                    color: '#ffffff',
                    textAlign: 'left',
                    // 底层按四元盒取 padding[3] 做左内边距；左侧留出拖拽箭头宽度，文字不压手柄
                    padding: [0, 6, 0, 14],
                    // 文字始终留在条内，超出部分裁掉（完整内容靠悬停详情卡看），
                    // 不挪到条外，避免压到相邻任务条
                    textOverflow: 'clip',
                },
                barStyle: (args) => ({
                    barColor: resolveBarColor(args.taskRecord as Record<string, unknown>),
                    completedBarColor: 'rgba(0,0,0,0.18)',
                    cornerRadius: 3,
                    // 边框加深：相邻同色条靠边框区分
                    borderColor: 'rgba(0,0,0,0.45)',
                    borderLineWidth: 1,
                    // barStyle 为函数时底层直接采用返回值、不合并默认值：
                    // 条高（width）必须显式给，否则画出来的任务条高度是 undefined
                    // 条厚取行高的 0.6，上下各留 ~20% 行高的空白，单泳道行也不贴边
                    width: p.barHeight ?? Math.round((p.rowHeight ?? 40) * 0.6),
                }),
                hoverBarStyle: { barOverlayColor: 'rgba(255,255,255,0.25)' },
                selectedBarStyle: { borderColor: '#1677ff', borderLineWidth: 2 },
                selectable: true,
                // 时间范围由组件按数据自管：不让拖拽到边缘时偷偷扩展 minDate/maxDate 并整幅重画
                moveToExtendDateRange: false,
                // 默认不允许拖动/改长短：未显式开启时直接传 false，避免底层因函数恒真而启出手柄
                moveable:
                    p.moveable === undefined || p.moveable === false
                        ? false
                        : (args) => {
                              const lockField = propsRef.current.lockField ?? 'Locked';
                              if ((args.taskRecord as Record<string, unknown>)[lockField])
                                  return false;
                              const moveable = propsRef.current.moveable;
                              return typeof moveable === 'function'
                                  ? moveable(args.taskRecord as Record<string, unknown>)
                                  : moveable === true;
                          },
                resizable:
                    p.resizable === undefined || p.resizable === false
                        ? false
                        : (args) => {
                              const lockField = propsRef.current.lockField ?? 'Locked';
                              if ((args.taskRecord as Record<string, unknown>)[lockField])
                                  return false;
                              const resizable = propsRef.current.resizable;
                              return typeof resizable === 'function'
                                  ? resizable(args.taskRecord as Record<string, unknown>)
                                  : resizable === true
                                    ? true
                                    : Array.isArray(resizable)
                                      ? resizable
                                      : false;
                          },
                progressAdjustable: (args) => {
                    const lockField = propsRef.current.lockField ?? 'Locked';
                    if ((args.taskRecord as Record<string, unknown>)[lockField]) return false;
                    return propsRef.current.progressAdjustable === true;
                },
            },
            taskListTable: {
                ...extra.taskListTable,
                columns: freshColumns,
                // Gantt 内部会往 theme 上写表头底色 / 边框，给克隆，别污染 GridTable 的全局 THEME
                theme: THEME.extends({}),
                // 'auto'：由列宽之和反算左表宽度并同步主画布 left，避免两者错位
                tableWidth,
                defaultColWidth: 100,
                minTableWidth: 60,
                maxTableWidth: 480,
                emptyTip: { text: translate('暂无数据') },
            },
        };
    }, []);

    // 建表：只跑一次；后续变化走下面的同步 effect
    // ② 建表与底层守卫（超宽条惯性、时间模式还原、逐列隐藏）
    useLayoutEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const gantt = new Gantt(container, buildOptions());
        ganttRef.current = gantt;
        installDragGuards(gantt, propsRef);
        applyResizeArrows(gantt);
        const insertion = createInsertion(gantt, propsRef);
        const detachInsertion = insertion.attach();
        bindGanttEvents(gantt, {
            propsRef,
            builtRef,
            pendingResizeRef,
            insertion,
            setTooltip,
            setMenu,
        });

        let disposed = false;
        const observer = new ResizeObserver(() => {
            if (disposed) return;
            if (container.clientWidth > 0 && container.clientHeight > 0) gantt._resize();
        });
        observer.observe(container);
        propsRef.current.onReady?.(gantt);

        return () => {
            disposed = true;
            observer.disconnect();
            detachInsertion();
            gantt.release();
            ganttRef.current = null;
        };
    }, [buildOptions]);

    // 数据 / 范围同步：setRecords + updateDateRange，保留用户滚动位置
    const firstDataSync = useRef(true);
    useLayoutEffect(() => {
        const gantt = ganttRef.current;
        if (!gantt) return;
        if (firstDataSync.current) {
            firstDataSync.current = false;
            return;
        }
        const left = gantt.scrollLeft;
        const top = gantt.scrollTop;
        gantt.updateDateRange(range.minDate, range.maxDate);
        gantt.setRecords(built.records);
        applyResizeArrows(gantt);
        gantt.scrollLeft = left;
        gantt.scrollTop = top;
    }, [built, range]);

    // 配置同步（列 / 视图 / 缩放 / 字段等）：updateOption 全量重解析，保留滚动位置
    const firstOptionSync = useRef(true);
    useLayoutEffect(() => {
        const gantt = ganttRef.current;
        if (!gantt) return;
        if (firstOptionSync.current) {
            firstOptionSync.current = false;
            return;
        }
        const left = gantt.scrollLeft;
        const top = gantt.scrollTop;
        gantt.updateOption(buildOptions());
        applyResizeArrows(gantt);
        gantt.scrollLeft = left;
        gantt.scrollTop = top;
    }, [
        buildOptions,
        columns,
        taskTableWidth,
        scale,
        colWidth,
        textField,
        barText,
        progressField,
        links,
        hideWeekend,
        hideColumn,
        showToday,
        ganttOptions,
        rowHeight,
        startField,
        endField,
        groupTitle,
        barHeight,
        groupField,
        t,
        locale,
    ]);

    // 菜单打开期间：点菜单外 / Esc 关闭
    useEffect(() => {
        if (!menu) return;
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as HTMLElement | null;
            if (!target?.closest?.('.ant-dropdown')) setMenu(null);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setMenu(null);
        };
        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [menu]);

    const scrollToToday = useCallback(() => {
        ganttRef.current?.scrollToMarkLine(new Date());
    }, []);

    useImperativeHandle(
        ref,
        () => ({
            getGantt: () => ganttRef.current,
            scrollToDate: (date) =>
                ganttRef.current?.scrollToMarkLine(date instanceof Date ? date : new Date(date)),
            scrollToToday,
            refresh: () => ganttRef.current?._resize(),
            getRecords: () => {
                const gantt = ganttRef.current;
                if (!gantt) return [];
                const p = propsRef.current;
                const parents = gantt.records as Record<string, unknown>[];
                return p.groupField
                    ? parents.flatMap(
                          (r) => (r.children ?? []) as Record<string, unknown>[],
                      )
                    : parents;
            },
            arrange: (options) => {
                const p = propsRef.current;
                const built = buildGanttRecords({
                    records: p.records,
                    rowKey: p.rowKey ?? 'ID',
                    startField: p.startField ?? 'StartDate',
                    endField: p.endField ?? 'EndDate',
                    groupField: p.groupField,
                    groups: p.groups,
                    groupTitleField: p.groupTitleField,
                    barText: p.barText,
                    scale: scaleRef.current,
                    hideColumn: p.hideColumn,
                    singleRow: options?.compact === false,
                    autoArrange: options?.compact !== false,
                    lockField: p.lockField,
                    translate: tRef.current,
                });
                return p.groupField
                    ? built.records.flatMap(
                          (r) => (r.children ?? []) as Record<string, unknown>[],
                      )
                    : built.records;
            },
        }),
        [scrollToToday],
    );

    const changeScale = (next: GanttScale) => {
        setInnerScale(next);
        propsRef.current.onScaleChange?.(next);
    };

    const tooltipContent =
        tooltip &&
        (typeof props.tooltip === 'function' ? (
            props.tooltip(tooltip.record)
        ) : (
            <>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                    {String(tooltip.record[textField] ?? '')}
                </div>
                <div style={{ color: 'rgba(0,0,0,0.65)' }}>
                    {dayjs(tooltip.record[startField] as string).format('YYYY-MM-DD')}
                    {' ~ '}
                    {dayjs(tooltip.record[endField] as string).format('YYYY-MM-DD')}
                </div>
                {progressField && tooltip.record[progressField] != null ? (
                    <div style={{ color: 'rgba(0,0,0,0.65)' }}>
                        {t('进度：{value}%', { vars: { value: String(tooltip.record[progressField]) } })}
                    </div>
                ) : null}
            </>
        ));

    return (
        <div
            className={className}
            style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                height: '100%',
                minHeight: 0,
                background: '#fff',
                ...style,
            }}
        >
            <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
                <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
                {loading ? (
                    <div className="grid-table-loading">
                        <Spin size="large" />
                        <span>{t(loadingTip)}</span>
                    </div>
                ) : null}
                <GanttLockBadges
                    ganttRef={ganttRef}
                    lockField={props.lockField}
                    onToggle={props.onLockChange}
                />
            </div>
            {toolbar ? (
                <GanttToolbar
                    scale={scale}
                    colWidth={colWidth}
                    zoomable={zoomable}
                    extra={toolbarExtra}
                    onScaleChange={changeScale}
                    onColWidthChange={setColWidth}
                    onToday={scrollToToday}
                />
            ) : null}
            {tooltip && tooltipContent ? (
                <GanttTooltip x={tooltip.x} y={tooltip.y}>
                    {tooltipContent}
                </GanttTooltip>
            ) : null}
            {menu ? (
                <GanttContextMenu
                    x={menu.x}
                    y={menu.y}
                    items={menu.items}
                    onSelect={(key) => {
                        propsRef.current.onMenuClick?.(key, menu.info);
                        setMenu(null);
                    }}
                    onClose={() => setMenu(null)}
                />
            ) : null}
        </div>
    );
});

GanttChart.displayName = 'GanttChart';
