/**
 * 甘特图控件演示页。
 * 数据形态仿 V0339「织造生产安排」：资源 = 产线，任务条 = 二级计划，
 * 状态着色与右键菜单（计划插入 / 拆分计划 / 删除）对照旧页面。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, MouseEvent as ReactMouseEvent } from 'react';
import { Button, Checkbox, message, Modal, Table } from 'antd';
import { DeleteOutlined, ScissorOutlined, InsertRowAboveOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { GanttChart } from '@/components/gantt';
import { resolveExternalDrop } from '@/components/gantt/externalDrop';
import type {
    GanttBarMoveInfo,
    GanttBarResizeInfo,
    GanttChartApi,
    GanttGroup,
    GanttTimeColumn,
} from '@/components/gantt';

const STATUS_COLORS: Record<number, string> = {
    0: '#52c41a', // 正常（旧 MediumSeaGreen）
    1: '#8c3a2b', // 超出计划结束（旧 Brown）
    2: '#fa8c16', // 警告（旧 Orange）
    3: '#8c8c8c', // 占用（旧 Gray）
};
const STATUS_NAMES: Record<number, string> = {
    0: '正常',
    1: '超出计划结束',
    2: '警告',
    3: '占用',
};

const WORK_LINES: GanttGroup[] = [
    { key: 'WL01', title: '织造一号线', record: { ID: 'WL01', NameDesc: '织造一号线' } },
    { key: 'WL02', title: '织造二号线', record: { ID: 'WL02', NameDesc: '织造二号线' } },
    { key: 'WL03', title: '织造三号线', record: { ID: 'WL03', NameDesc: '织造三号线' } },
    { key: 'WL04', title: '织造四号线', record: { ID: 'WL04', NameDesc: '织造四号线' } },
    { key: 'WL05', title: '织造五号线', record: { ID: 'WL05', NameDesc: '织造五号线' } },
    { key: 'WL06', title: '备用产线', record: { ID: 'WL06', NameDesc: '备用产线' } },
];

/** 待排订单：从左侧表格拖到甘特图，按落点生成计划 */
const PENDING = [
    { ID: 'D001', OrderNo: 'PO20262001', Style: '款式B1', Days: 3 },
    { ID: 'D002', OrderNo: 'PO20262002', Style: '款式B2', Days: 5 },
    { ID: 'D003', OrderNo: 'PO20262003', Style: '款式B3', Days: 2 },
];

function makePlans(): Record<string, unknown>[] {
    const base = dayjs().startOf('day');
    const rows: Record<string, unknown>[] = [];
    let seq = 1;
    const add = (line: string, offset: number, days: number, status: number, progress: number) => {
        const start = base.add(offset, 'day');
        rows.push({
            ID: `P${String(seq).padStart(4, '0')}`,
            WorkLineID: line,
            StartDate: start.format('YYYY-MM-DD'),
            EndDate: start.add(days - 1, 'day').format('YYYY-MM-DD'),
            Description: `PO2026${String(1000 + seq)} 款式A${seq} 数量${800 + seq * 60}`,
            Status: status,
            Progress: progress,
        });
        seq += 1;
    };
    add('WL01', -6, 5, 0, 80);
    add('WL01', -1, 6, 0, 30);
    add('WL01', 2, 4, 2, 0); // 与上一条重叠 → 自动分层
    add('WL01', 7, 5, 0, 0);
    add('WL02', -4, 8, 1, 60);
    add('WL02', 5, 6, 0, 0);
    add('WL02', 6, 3, 3, 0); // 重叠
    add('WL03', -2, 4, 0, 50);
    add('WL03', 3, 7, 0, 0);
    add('WL03', 4, 5, 2, 0); // 重叠
    add('WL03', 11, 4, 0, 0);
    add('WL04', 0, 10, 0, 10);
    add('WL04', 12, 6, 0, 0);
    add('WL05', -8, 6, 1, 100);
    add('WL05', -1, 9, 0, 20);
    add('WL05', 9, 5, 0, 0);
    // 带时分的计划：小时档下按 08:00~18:00 显示，而非被拉成整天
    rows.push({
        ID: 'P0017',
        WorkLineID: 'WL04',
        StartDate: `${base.add(1, 'day').format('YYYY-MM-DD')} 08:00`,
        EndDate: `${base.add(2, 'day').format('YYYY-MM-DD')} 18:00`,
        Description: 'PO20261017 款式A17 设备检修',
        Status: 2,
        Progress: 40,
    });
    // 同一天但时间首尾相接（夜班 21:00→09:00、白班 09:00→23:00）：
    // 日档下应同处一条线，只有时间真正重叠才分层
    rows.push({
        ID: 'P0018',
        WorkLineID: 'WL06',
        StartDate: `${base.add(-1, 'day').format('YYYY-MM-DD')} 21:00`,
        EndDate: `${base.format('YYYY-MM-DD')} 09:00`,
        Description: 'PO20261018 款式A18 夜班',
        Status: 0,
        Progress: 60,
    });
    rows.push({
        ID: 'P0019',
        WorkLineID: 'WL06',
        StartDate: `${base.format('YYYY-MM-DD')} 09:00`,
        EndDate: `${base.add(1, 'day').format('YYYY-MM-DD')} 23:00`,
        Description: 'PO20261019 款式A19 白班',
        Status: 0,
        Progress: 20,
    });
    return rows;
}

export default function Demo() {
    const [records, setRecords] = useState<Record<string, unknown>[]>(() =>
        makePlans().map((r) => (r.ID === "P0002" ? { ...r, Locked: 1 } : r)),
    );
    const [hideOffHours, setHideOffHours] = useState(false);
    const ref = useRef<GanttChartApi>(null);
    const draggingRef = useRef<{ OrderNo: string; Style: string; Days: number } | null>(null);
    const [ghost, setGhost] = useState<{ left: number; top: number; width: number; label: string } | null>(
        null,
    );
    const [orderModal, setOrderModal] = useState(false);
    const [floating, setFloating] = useState<(typeof PENDING)[number] | null>(null);
    const [floatPos, setFloatPos] = useState({ x: 0, y: 0 });
    const [messageApi, contextHolder] = message.useMessage();

    // 弹窗选单后：计划条跟随鼠标，Esc 取消
    useEffect(() => {
        if (!floating) return;
        const onMove = (e: MouseEvent) => setFloatPos({ x: e.clientX, y: e.clientY });
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setFloating(null);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('keydown', onKey);
        };
    }, [floating]);

    const placeFloating = (event: ReactMouseEvent<HTMLDivElement>) => {
        if (!floating) return;
        const point = resolveExternalDrop(ref.current?.getGantt(), event, {
            groupField: 'WorkLineID',
            days: floating.Days,
        });
        if (!point?.groupKey) return;
        setRecords((prev) => [
            ...prev,
            {
                ID: `N${Date.now()}`,
                WorkLineID: point.groupKey,
                StartDate: dayjs(point.startDate).format('YYYY-MM-DD HH:mm:ss'),
                EndDate: dayjs(point.endDate).format('YYYY-MM-DD HH:mm:ss'),
                Description: `${floating.OrderNo} ${floating.Style}`,
                Status: 2,
                Progress: 0,
            },
        ]);
        messageApi.success(`已加入 ${String(point.groupKey)} 的计划`);
        setFloating(null);
    };

    // 逐列隐藏交给回调：小时档藏 20:00~8:00，日档藏周末；需求变了只改这里
    const hideColumn = useCallback(
        (col: GanttTimeColumn) => {
            if (!hideOffHours) return false;
            if (col.unit === 'hour') {
                const h = col.startDate.getHours();
                return h < 8 || h >= 20;
            }
            if (col.unit === 'day') {
                const d = col.startDate.getDay();
                return d === 0 || d === 6;
            }
            return false;
        },
        [hideOffHours],
    );

    const applyDates = (info: GanttBarMoveInfo | GanttBarResizeInfo, crossLine: boolean) => {
        // 回写粒度跟随原记录：带时分的保留时分，日期-only 的仍是整天
        const fmt = (date: Date, orig: unknown) =>
            dayjs(date).format(
                typeof orig === 'string' && orig.length > 10 ? 'YYYY-MM-DD HH:mm' : 'YYYY-MM-DD',
            );
        setRecords((prev) => {
            let next = prev.map((row) =>
                row.ID === info.record.ID
                    ? {
                          ...row,
                          StartDate: fmt(info.startDate, row.StartDate),
                          EndDate: fmt(info.endDate, row.EndDate),
                          ...(crossLine && info.record.WorkLineID !== undefined
                              ? { WorkLineID: (info as GanttBarMoveInfo).toGroupKey }
                              : {}),
                      }
                    : row,
            );
            for (const s of (info as GanttBarMoveInfo).shifted ?? []) {
                next = next.map((row) =>
                    row.ID === s.record.ID
                        ? {
                              ...row,
                              StartDate: fmt(s.startDate, row.StartDate),
                              EndDate: fmt(s.endDate, row.EndDate),
                          }
                        : row,
                );
            }
            return next;
        });
        messageApi.success(`已更新 ${String(info.record.ID)} 的排期`);
    };

    const groups = useMemo(() => WORK_LINES, []);
    // 跟随条宽度按日档列宽估算（仅 demo 视觉，实际落点由 resolveExternalDrop 计算）
    const floatWidth = Math.max(60, (floating?.Days ?? 3) * 52);

    const handleDrop = (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setGhost(null);
        const raw = event.dataTransfer.getData('text/plain');
        if (!raw) return;
        const order = JSON.parse(raw) as { OrderNo: string; Style: string; Days: number };
        const point = resolveExternalDrop(ref.current?.getGantt(), event, {
            groupField: 'WorkLineID',
            days: order.Days,
        });
        if (!point || !point.groupKey) return;
        setRecords((prev) => [
            ...prev,
            {
                ID: `N${Date.now()}`,
                WorkLineID: point.groupKey,
                StartDate: dayjs(point.startDate).format('YYYY-MM-DD HH:mm:ss'),
                EndDate: dayjs(point.endDate).format('YYYY-MM-DD HH:mm:ss'),
                Description: `${order.OrderNo} ${order.Style}`,
                Status: 2,
                Progress: 0,
            },
        ]);
        messageApi.success(`已加入 ${String(point.groupKey)} 的计划`);
    };

    const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        const order = draggingRef.current;
        if (!order) return;
        const point = resolveExternalDrop(ref.current?.getGantt(), event, {
            groupField: 'WorkLineID',
            days: order.Days,
        });
        setGhost(
            point?.ghost
                ? {
                      left: point.ghost.left,
                      top: point.ghost.top,
                      width: point.ghost.width,
                      label: `${order.OrderNo} ${order.Style}`,
                  }
                : null,
        );
    };

    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                height: '100vh',
                overflow: 'hidden',
            }}
        >
            {contextHolder}
            <div
                style={{
                    flex: '0 0 auto',
                    padding: '10px 16px',
                    fontSize: 15,
                    fontWeight: 600,
                    borderBottom: '1px solid #f0f0f0',
                }}
            >
                甘特图控件演示 · 织造生产安排（仿 V0339）
            </div>
            <div
                style={{
                    flex: 1,
                    minHeight: 0,
                    padding: 12,
                    display: 'flex',
                    gap: 12,
                    overflow: 'hidden',
                }}
            >
                <div
                    style={{
                        flex: '0 0 240px',
                        overflow: 'auto',
                        border: '1px solid #f0f0f0',
                        borderRadius: 4,
                        padding: 8,
                        minHeight: 0,
                    }}
                >
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                        待排订单（拖到甘特图）
                    </div>
                    <Table
                        size="small"
                        pagination={false}
                        rowKey="ID"
                        dataSource={PENDING}
                        columns={[
                            { title: '单号', dataIndex: 'OrderNo' },
                            { title: '天数', dataIndex: 'Days', width: 56 },
                        ]}
                        onRow={(record) => ({
                            draggable: true,
                            onDragStart: (e) => {
                                draggingRef.current = record;
                                e.dataTransfer.setData('text/plain', JSON.stringify(record));
                                e.dataTransfer.effectAllowed = 'copy';
                                // 原生拖拽影像：计划条样式，鼠标在表格上时也能看出来在拖
                                const dragEl = document.createElement('div');
                                dragEl.textContent = `${record.OrderNo} ${record.Style}`;
                                Object.assign(dragEl.style, {
                                    position: 'fixed',
                                    top: '-1000px',
                                    left: '-1000px',
                                    padding: '2px 8px',
                                    background: '#fa8c16',
                                    color: '#fff',
                                    border: '1px solid rgba(0,0,0,0.45)',
                                    borderRadius: '3px',
                                    fontSize: '12px',
                                });
                                document.body.appendChild(dragEl);
                                e.dataTransfer.setDragImage(dragEl, 10, 10);
                                window.setTimeout(() => dragEl.remove(), 0);
                            },
                            onDragEnd: () => {
                                draggingRef.current = null;
                                setGhost(null);
                            },
                        })}
                    />
                </div>
                <div
                    style={{
                        flex: 1,
                        minHeight: 0,
                        position: 'relative',
                        cursor: floating ? 'crosshair' : undefined,
                    }}
                    onDragOver={handleDragOver}
                    onDragLeave={() => setGhost(null)}
                    onDrop={handleDrop}
                    onClick={placeFloating}
                >
                    {ghost ? (
                        <div
                            style={{
                                position: 'absolute',
                                left: ghost.left,
                                top: ghost.top,
                                width: ghost.width,
                                height: 24,
                                zIndex: 20,
                                pointerEvents: 'none',
                                display: 'flex',
                                alignItems: 'center',
                                padding: '0 8px',
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                                background: 'rgba(250,140,22,0.12)',
                                color: '#ad4e00',
                                border: '1px dashed #fa8c16',
                                borderRadius: 3,
                                fontSize: 12,
                            }}
                        />
                    ) : null}
                <GanttChart
                    records={records}
                    groups={groups}
                    groupField="WorkLineID"
                    groupTitleField="NameDesc"
                    groupTitle="计划产线"
                    progressField="Progress"
                    barText={(r) => `${String(r.Description)}（${String(r.Progress)}%）`}
                    hideColumn={hideColumn}
                    onLockChange={(record, locked) => {
                        setRecords((prev) =>
                            prev.map((r) =>
                                r.ID === record.ID ? { ...r, Locked: locked ? 1 : 0 } : r,
                            ),
                        );
                    }}
                    ref={ref}
                    moveable
                    insertShift
                    barColor={(record) => STATUS_COLORS[Number(record.Status)] ?? '#1677ff'}
                    columns={[{ field: 'NameDesc', title: '计划产线', width: 140 }]}
                    taskTableWidth={150}
                    toolbarExtra={
                        <>
                            <Checkbox
                                checked={hideOffHours}
                                onChange={(e) => setHideOffHours(e.target.checked)}
                            >
                                隐藏非工作时段
                            </Checkbox>
                            <Button
                                size="small"
                                onClick={() => {
                                    const arranged = ref.current?.arrange();
                                    if (arranged?.length) {
                                        setRecords(arranged);
                                        messageApi.success('已自动整理');
                                    }
                                }}
                            >
                                自动整理
                            </Button>
                            <Button size="small" onClick={() => setOrderModal(true)}>
                                弹窗选单
                            </Button>
                        </>
                    }
                    tooltip={(record) => (
                        <>
                            <div style={{ fontWeight: 600, marginBottom: 4 }}>
                                {String(record.Description)}
                            </div>
                            <div style={{ color: 'rgba(0,0,0,0.65)' }}>
                                {String(record.StartDate)} ~ {String(record.EndDate)}
                            </div>
                            <div style={{ color: 'rgba(0,0,0,0.65)' }}>
                                状态：{STATUS_NAMES[Number(record.Status)]}　进度：
                                {String(record.Progress)}%
                            </div>
                        </>
                    )}
                    contextMenu={() => [
                        { key: 'insert', label: '计划插入', icon: <InsertRowAboveOutlined /> },
                        { key: 'split', label: '拆分计划', icon: <ScissorOutlined /> },
                        {
                            key: 'delete',
                            label: '删除',
                            icon: <DeleteOutlined />,
                            danger: true,
                            dividerBefore: true,
                        },
                    ]}
                    onMenuClick={(key, info) => {
                        if (key === 'delete') {
                            setRecords((prev) => prev.filter((row) => row.ID !== info.record.ID));
                            messageApi.success(`已删除 ${String(info.record.ID)}`);
                        } else {
                            messageApi.info(
                                `${key === 'insert' ? '计划插入' : '拆分计划'}：${String(info.record.ID)}`,
                            );
                        }
                    }}
                    onBarMove={(info) => applyDates(info, true)}
                    onBarResize={(info) => applyDates(info, false)}
                    onBarClick={(info) => {
                        messageApi.info(`选中 ${String(info.record.ID)}`);
                    }}
                    onReady={(gantt) => {
                        (window as unknown as Record<string, unknown>).__gantt = gantt;
                    }}
                />
                </div>
            </div>
            {floating ? (
                <div
                    style={{
                        position: 'fixed',
                        left: floatPos.x,
                        top: floatPos.y,
                        width: floatWidth,
                        height: 24,
                        zIndex: 1200,
                        pointerEvents: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        padding: '0 8px',
                        overflow: 'hidden',
                        whiteSpace: 'nowrap',
                        background: '#fa8c16',
                        color: '#fff',
                        border: '1px solid rgba(0,0,0,0.45)',
                        borderRadius: 3,
                        fontSize: 12,
                    }}
                >
                    {floating.OrderNo} {floating.Style}
                </div>
            ) : null}
            <Modal
                open={orderModal}
                title="待排订单"
                footer={null}
                onCancel={() => setOrderModal(false)}
                width={420}
            >
                <Table
                    size="small"
                    pagination={false}
                    rowKey="ID"
                    dataSource={PENDING}
                    columns={[
                        { title: '单号', dataIndex: 'OrderNo' },
                        { title: '款式', dataIndex: 'Style' },
                        { title: '天数', dataIndex: 'Days', width: 56 },
                    ]}
                    onRow={(record) => ({
                        onDoubleClick: () => {
                            setFloating(record);
                            setOrderModal(false);
                        },
                        style: { cursor: 'pointer' },
                    })}
                />
                <div style={{ marginTop: 8, fontSize: 12, color: '#8c8c8c' }}>
                    双击一行，弹窗关闭后移动鼠标到甘特图点击放置（Esc 取消）
                </div>
            </Modal>
        </div>
    );
}
