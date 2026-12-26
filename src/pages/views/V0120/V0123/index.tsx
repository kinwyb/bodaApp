import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Form, Input} from 'antd';
import {DateRangePicker} from '@/components/DateRangePicker';
import {SearchOutlined} from '@ant-design/icons';
import type {Dayjs} from 'dayjs';
import {misProductionMonitorApi, type ProductionMonitorQueryRes} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi} from '@/components/grid-table';
import type {FilterModel} from '@/components/grid-table/TableFilter';
import {registerAntdNumberEditor} from '@/components/grid-table/editors/register';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {OrderCodeSelect} from '@/components/quick-select';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {formatDate, now, toDayjs, toNumberOrZero} from '@/utils';
import {createProductionMonitorBridge, type ProductionMonitorBridgeContext} from './bridged';
import {PRODUCTION_MONITOR_COLUMNS} from './columns';
import {type ProductionMonitorCommandContext, useProductionMonitorCommands} from './command';
import {runProductionMonitorAudit} from './command/auditAction';
import {ChangeLogModal} from './models/changeLog';
import type {ProductionMonitorQueryState, ProductionMonitorRow} from './types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0120_V0123");


registerAntdNumberEditor('production-monitor-pieces', {min: 0, precision: 0}, {
    validator: (value) => (Number.isInteger(value) && (value ?? 0) >= 0 ? undefined : '请输入有效数量'),
});

const PIECES_EDITABLE_FIELDS = {Pieces: 'production-monitor-pieces'};

type SearchValues = {
    dateRange: [Dayjs, Dayjs];
    orderCode?: string;
    machineCode?: string;
    roomCode?: string;
    dispatchNo?: string;
};

function toRow(row: ProductionMonitorQueryRes): ProductionMonitorRow {
    const pieces = toNumberOrZero(row.Pieces);
    const cycle = toNumberOrZero(row.Cycle);
    const audit = toNumberOrZero(row.Flag) === 1 ? '审核' : '';
    const adjust = toNumberOrZero(row.Flag2) === 1 ? '调整' : '';
    let status = audit;
    if (adjust) {
        status = status ? status + "," + adjust : adjust;
    }
    return {...row, ZPTime: cycle * pieces / 3600, Status: status};
}

const ProductionMonitorPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const [form] = Form.useForm<SearchValues>();
    const tableRef = useRef<FilterTableApi | null>(null);
    const editingRef = useRef(false);
    const loadSeqRef = useRef(0);
    const pendingQueryRef = useRef<(() => void) | null>(null);
    const loadedAtRef = useRef<number | undefined>(undefined);
    const [rows, setRows] = useState<ProductionMonitorRow[]>([]);
    const [query, setQuery] = useState<ProductionMonitorQueryState | null>(null);
    const [loading, setLoading] = useState(false);
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const savingCountRef = useRef(0);
    const savingWaitersRef = useRef<Array<() => void>>([]);
    const [activeRow, setActiveRow] = useState<ProductionMonitorRow | null>(null);
    const [selectionCount, setSelectionCount] = useState(0);
    const [filters, setFilters] = useState<FilterModel>({});
    const [dialogOpen, setDialogOpen] = useState(false);
    const [dialogRow, setDialogRow] = useState<ProductionMonitorRow | null>(null);
    const initialStart = useMemo(() => now().add(-1, 'day'), []);
    const initialEnd = useMemo(() => now(), []);

    const settleQuery = useCallback(() => {
        const settle = pendingQueryRef.current;
        pendingQueryRef.current = null;
        settle?.();
    }, []);

    const loadData = useCallback(async () => {
        if (!query) return;
        const seq = ++loadSeqRef.current;
        setLoading(true);
        try {
            const result = await misProductionMonitorApi.queryList({
                StartDate: query.startDate,
                EndDate: query.endDate,
                OrderCode: query.orderCode,
                MachineCode: query.machineCode,
                RoomCode: query.roomCode,
            });
            // 连续提交会并发刷新；只让最后一次请求回填，避免旧结果覆盖新数据
            if (seq !== loadSeqRef.current) return;
            setRows((result.data ?? []).map(toRow));
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            setActiveRow(null);
            setSelectionCount(0);
        } catch (error) {
            if (seq !== loadSeqRef.current) return;
            void message.error(ErrorMessage(error, '数据加载失败'));
        } finally {
            if (seq === loadSeqRef.current) {
                setLoading(false);
                settleQuery();
            }
        }
    }, [message, query, settleQuery]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const applyQuery = useCallback((next: ProductionMonitorQueryState): Promise<void> =>
        new Promise((resolve) => {
            pendingQueryRef.current = resolve;
            form.setFieldsValue({
                dateRange: [toDayjs(next.startDate)!, toDayjs(next.endDate)!],
                orderCode: next.orderCode,
                machineCode: next.machineCode,
                roomCode: next.roomCode,
            });
            setQuery({...next});
            window.setTimeout(() => {
                if (pendingQueryRef.current !== resolve) return;
                pendingQueryRef.current = null;
                resolve();
            }, 12000);
        }), [form]);

    const getSelectedRows = useCallback((): ProductionMonitorRow[] => {
        const selection = tableRef.current?.getSelection();
        return (selection?.rows ?? []).filter((row) => row.ID !== undefined && row.ID !== null) as ProductionMonitorRow[];
    }, []);

    const changePieces = useCallback(async (rowId: string, pieces: number) => {
        const target = rows.find((row) => String(row.ID ?? '') === rowId);
        if (!target) throw new Error(`未找到行 ${rowId}，请重新 data.page 取 rowId`);
        await misProductionMonitorApi.qtyChange(toNumberOrZero(target.ID), pieces, -1);
        await loadData();
    }, [rows, loadData]);

    const openChangeLog = useCallback((rowId: string) => {
        const target = rows.find((row) => String(row.ID ?? '') === rowId);
        if (!target) throw new Error(`未找到行 ${rowId}，请重新 data.page 取 rowId`);
        if (toNumberOrZero(target.ID) < 1) throw new Error('缺少 fmid，无法打开调整记录');
        setDialogRow(target);
        setDialogOpen(true);
    }, [rows]);

    const handlePiecesChange = useCallback((info: {
        field: string;
        record?: Record<string, unknown>;
        value: unknown
    }) => {
        if (info.field !== 'Pieces') return;
        const rowId = String(info.record?.ID ?? '');
        if (!rowId) return;
        savingCountRef.current += 1;
        setSaving(true);
        void changePieces(rowId, toNumberOrZero(info.value))
            .catch((error) => {
                void message.error(ErrorMessage(error, '数据修改失败'));
            })
            .finally(() => {
                savingCountRef.current = Math.max(0, savingCountRef.current - 1);
                if (savingCountRef.current > 0) return;
                setSaving(false);
                const waiters = savingWaitersRef.current.splice(0);
                waiters.forEach((resolve) => resolve());
            });
    }, [changePieces, message]);

    const toggleEditing = useCallback(async (): Promise<boolean> => {
        if (editingRef.current) {
            tableRef.current?.getTable()?.cancelEditCell();
            // 回车提交后的保存是异步的：先等最后一批提交落库并刷新，再退出编辑态，
            // 避免用户紧跟着点「取消编辑」时看起来把这次提交吞掉了。
            if (savingCountRef.current > 0) {
                await new Promise<void>((resolve) => {
                    savingWaitersRef.current.push(resolve);
                });
            }
            editingRef.current = false;
            setEditing(false);
            return false;
        }
        editingRef.current = true;
        setEditing(true);
        return true;
    }, []);

    const editableFields = useMemo<Record<string, string> | undefined>(
        () => (editing ? PIECES_EDITABLE_FIELDS : undefined),
        [editing],
    );

    const commandContext = useMemo<ProductionMonitorCommandContext>(() => ({
        message,
        modal,
        tableRef,
        editing,
        saving,
        selectionCount,
        getSelectedRows,
        toggleEditing,
        reload: loadData,
    }), [message, modal, editing, saving, selectionCount, getSelectedRows, toggleEditing, loadData]);
    const commands = useProductionMonitorCommands(commandContext);
    const auditSelected = useCallback(() => runProductionMonitorAudit(commandContext), [commandContext]);

    const bridgeContext = useMemo<ProductionMonitorBridgeContext>(() => ({
        view,
        query,
        commands,
        editing,
        activeRow,
        selectionCount,
        applyQuery,
        auditSelected,
        toggleEditing,
        changePieces,
        openChangeLog,
        readTable: () => tableRef.current,
        loadedAt: () => loadedAtRef.current,
    }), [view, query, commands, editing, activeRow, selectionCount, applyQuery, auditSelected, toggleEditing, changePieces, openChangeLog]);
    const bridge = useMemo(() => createProductionMonitorBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <Form
                className="page-search"
                form={form}
                layout="inline"
                style={{marginTop: 12}}
                initialValues={{dateRange: [initialStart, initialEnd]}}
                onFinish={(values) => {
                    const [start, end] = values.dateRange;
                    const dispatchText = values.dispatchNo?.trim() ?? '';
                    setFilters((previous) => {
                        const next = {...previous};
                        if (dispatchText) next.DispatchNo = {text: dispatchText};
                        else delete next.DispatchNo;
                        return next;
                    });
                    setQuery({
                        startDate: formatDate(start),
                        endDate: formatDate(end),
                        orderCode: values.orderCode?.trim() ?? '',
                        machineCode: values.machineCode?.trim() ?? '',
                        roomCode: values.roomCode?.trim() ?? '',
                    });
                }}
            >
                <Form.Item name="dateRange" label={t("日期")} rules={[{required: true}]}>
                    <DateRangePicker allowClear={false}/>
                </Form.Item>
                <Form.Item name="orderCode" label={t("订单号")}>
                    <OrderCodeSelect style={{width: 130}}/>
                </Form.Item>
                <Form.Item name="machineCode" label={t("机台号")}>
                    <Input allowClear style={{width: 100}}/>
                </Form.Item>
                <Form.Item name="roomCode" label={t("厂别")}>
                    <Input allowClear style={{width: 120}}/>
                </Form.Item>
                <Form.Item name="dispatchNo" label={t("派工单号")}>
                    <Input allowClear style={{width: 160}}/>
                </Form.Item>
                <Form.Item>
                    <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>{t("查询")}</Button>
                </Form.Item>
            </Form>
            <FilterTable
                ref={tableRef}
                columns={PRODUCTION_MONITOR_COLUMNS}
                records={rows}
                rowKey="ID"
                checkboxSelection
                loading={loading}
                emptyTip={t("没有任何记录")}
                exportName={t("产量差异调整")}
                filters={filters}
                onFilterChange={setFilters}
                editableFields={editableFields}
                editCellTrigger="click"
                onCellValueChange={handlePiecesChange}
                onSelectedChange={(info) => setActiveRow((info.record as ProductionMonitorRow | undefined) ?? null)}
                onActiveSelectionChange={(info) => setSelectionCount(info.rowCount)}
                onCellDblClick={(info) => {
                    if (info.isSummaryRow) return;
                    if (info.field === 'Pieces' || info.field === '__grid_selection_checkbox__') return;
                    const rowId = String(info.record?.ID ?? '');
                    if (!rowId) return;
                    try {
                        openChangeLog(rowId);
                    } catch (error) {
                        void message.warning(ErrorMessage(error, '无法打开调整记录'));
                    }
                }}
            />
            <ChangeLogModal
                open={dialogOpen}
                view={view}
                row={dialogRow}
                onClose={() => setDialogOpen(false)}
                onChanged={() => void loadData()}
            />
        </div>
    );
};

export default ProductionMonitorPage;
