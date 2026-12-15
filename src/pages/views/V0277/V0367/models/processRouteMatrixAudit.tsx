/**
 * 工艺路线矩阵审核弹窗。
 *
 * 与旧客户端 `PRAuditForm` 一致：把当前矩阵的工序明细整份列出来，只有「审核」列可以点，
 * 其余列灰显只读。勾选 / 取消勾选会**立即调用后端**，没有保存按钮。
 *
 * 审核成功后的 `VDef6`（审核人）/ `VDef7`（审核时间）由页面按当前登录人回填 ——
 * 旧接口只返回成功与否，不会把明细对象带回来。
 */

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Modal, Typography} from 'antd';
import type {ProcessRouteMatrixDetail} from '@/api/schemas/nc/processRouteMatrix.ts';
import {processRouteMatrixApi} from '@/api/modules/nc/processRouteMatrix.ts';
import {ErrorMessage} from '@/api/request.ts';
import {
    GridTable,
    type GridTableApi,
    type GridTableCellStyleInfo,
    type GridTableCellValueChangeInfo,
    type GridTableEditableCellInfo,
} from '@/components/grid-table';
import {PROCESS_ITEM_COLUMNS} from '@/components/nc/processRouteMatrix/columns.ts';
import {rowKeyOf} from '@/components/nc/processRouteMatrix/rows.ts';
import {toUIColumns, useUIBridgeDialog, type UIDialogHost} from '@/pages/agent/ui-bridge';
import type {UIColumn} from '@/pages/agent/protocol';
import {useAuth} from '@/store/auth-context';
import {formatDateTime, now, toFlag, toStringOrEmpty} from '@/utils';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0277_V0367");

/** 审核弹窗里唯一可写的列：其余列只读并自动灰显 */
const AUDIT_EDITABLE_FIELDS: Record<string, string | true> = {VDef5: true};

type AuditRow = ProcessRouteMatrixDetail & {[key: string]: unknown};

export type ProcessRouteMatrixAuditProps = {
    open: boolean;
    /** 所属页面 view：打开期间由本弹窗接管界面桥 */
    view: string;
    matrixID: string;
    items: ProcessRouteMatrixDetail[];
    onClose: () => void;
};

/**
 * 解析界面桥传来的 audit 参数。
 *
 * 不能直接用 `toFlag`：它把无法识别的值都当 false，模型传错参数时就会静默变成
 * 「取消审核」。这里只接受明确的真假写法，其余一律报错。
 */
function parseAuditFlag(value: unknown): boolean {
    const normalized = typeof value === 'string' ? value.trim().toLowerCase() : value;
    if (normalized === true || normalized === 1 || normalized === '1'
        || normalized === 'true' || normalized === '是' || normalized === 'y' || normalized === 'yes') {
        return true;
    }
    if (normalized === false || normalized === 0 || normalized === '0'
        || normalized === 'false' || normalized === '否' || normalized === 'n' || normalized === 'no') {
        return false;
    }
    throw new Error(t("audit 参数需要 true（审核）或 false（取消审核）"));
}

export const ProcessRouteMatrixAudit: React.FC<ProcessRouteMatrixAuditProps> = ({
    open,
    view,
    matrixID,
    items,
    onClose,
}) => {
    const {message} = App.useApp();
    const {userInfo} = useAuth();
    const tableRef = useRef<GridTableApi | null>(null);
    const pendingRef = useRef<Set<string>>(new Set());
    const [rows, setRows] = useState<AuditRow[]>(() => items.map((item) => ({...item})));
    const rowsRef = useRef<AuditRow[]>(rows);

    useEffect(() => {
        rowsRef.current = rows;
    }, [rows]);

    const auditedCount = useMemo(
        () => rows.filter((row) => toFlag(row.VDef5)).length,
        [rows],
    );

    const columns = useMemo<UIColumn[]>(() => toUIColumns(PROCESS_ITEM_COLUMNS), []);

    /**
     * 审核 / 取消审核一行。
     *
     * `previousAudit` 只在表格勾选框已经先改掉界面值时传入（`onCellValueChange`）；
     * 界面桥调用时不传，直接读行上的当前值。
     */
    const applyAudit = useCallback(async (
        rowId: string,
        audit: boolean,
        previousAudit?: boolean,
    ): Promise<string> => {
        const row = rowsRef.current.find((item) => rowKeyOf(item).trim() === rowId);
        if (!row) throw new Error(t("没有找到这一行工序明细，请刷新后重试"));
        const detailID = rowKeyOf(row).trim();
        if (!detailID) throw new Error(t("这一行缺少明细ID，无法审核"));

        const previous = previousAudit ?? toFlag(row.VDef5);
        if (previous === audit) {
            return audit ? t("这一行已经是已审核状态") : t("这一行已经是未审核状态");
        }
        if (pendingRef.current.has(detailID)) {
            throw new Error(t("这一行正在提交审核状态，请稍候"));
        }

        pendingRef.current.add(detailID);
        tableRef.current?.repaint();
        try {
            await processRouteMatrixApi.detailAudit(detailID, audit);
            const auditor = audit
                ? (toStringOrEmpty(userInfo?.EmpName).trim() || toStringOrEmpty(userInfo?.EmpID).trim())
                : '';
            const auditTime = audit ? formatDateTime(now()) : '';
            setRows((current) => current.map((item) => (
                rowKeyOf(item).trim() === detailID
                    ? {...item, VDef5: audit ? 1 : 0, VDef6: auditor, VDef7: auditTime}
                    : item
            )));
            const text = audit ? t("已审核") : t("已取消审核");
            void message.success(text);
            return text;
        } catch (error) {
            // 失败要把勾选框退回去：GridTable 在点击时已经改过记录里的值
            setRows((current) => current.map((item) => (
                rowKeyOf(item).trim() === detailID ? {...item, VDef5: previous ? 1 : 0} : item
            )));
            const text = ErrorMessage(error, t("审核失败"));
            void message.error(text);
            throw new Error(text);
        } finally {
            pendingRef.current.delete(detailID);
            tableRef.current?.repaint();
        }
    }, [message, userInfo]);

    const revertCell = useCallback((record: Record<string, unknown>, previous: boolean) => {
        record.VDef5 = previous ? 1 : 0;
        setRows((current) => current.map((item) => (
            item === record ? {...item, VDef5: previous ? 1 : 0} : item
        )));
        tableRef.current?.repaint();
    }, []);

    const handleCellValueChange = useCallback((info: GridTableCellValueChangeInfo) => {
        if (info.field !== 'VDef5' || !info.record) return;
        const rowId = rowKeyOf(info.record).trim();
        const previous = toFlag(info.previousValue);
        if (!rowId) {
            revertCell(info.record, previous);
            return;
        }
        if (pendingRef.current.has(rowId)) {
            revertCell(info.record, previous);
            return;
        }
        void applyAudit(rowId, toFlag(info.value), previous).catch(() => undefined);
    }, [applyAudit, revertCell]);

    const canEditCell = useCallback((info: GridTableEditableCellInfo) => {
        if (info.field !== 'VDef5') return true;
        const rowId = toStringOrEmpty(info.rowKey).trim();
        return Boolean(rowId) && !pendingRef.current.has(rowId);
    }, []);

    const cellTooltip = useCallback((info: GridTableCellStyleInfo) => {
        if (info.field !== 'VDef5') return undefined;
        const rowId = toStringOrEmpty(info.rowKey).trim();
        if (!rowId) return t("这一行缺少明细ID，无法审核");
        if (pendingRef.current.has(rowId)) return t("正在提交审核状态");
        return undefined;
    }, []);

    /** 有审核请求在途时先不让关：否则页面重拉详情会抢在接口落地之前，显示成旧状态 */
    const handleClose = useCallback((): boolean => {
        if (pendingRef.current.size > 0) {
            void message.warning(t("正在提交审核状态"));
            return false;
        }
        onClose();
        return true;
    }, [message, onClose]);

    const bridge = useMemo<UIDialogHost>(() => ({
        snapshot: () => ({
            id: 'processRouteMatrixAudit',
            title: t("工艺路线矩阵审核"),
            mode: 'edit',
            recordId: matrixID || null,
            fields: [
                {
                    id: 'auditedCount',
                    label: t("审核进度"),
                    type: 'readonly',
                    value: `${auditedCount}/${rows.length}`,
                    readOnly: true,
                    hint: t("勾选「审核」即时生效"),
                },
            ],
            errors: [],
        }),
        actions: () => [
            {
                id: 'items.get',
                label: t("读取待审核工序"),
                group: 'form',
                returns: 'result',
                effect: 'read',
            },
            {
                id: 'items.audit',
                label: t("审核 / 取消审核一道工序"),
                group: 'form',
                effect: 'action',
                disabled: rows.length === 0,
                disabledReason: rows.length === 0 ? t("当前没有可审核的工序明细") : undefined,
                params: [
                    {
                        name: 'rowId',
                        type: 'text',
                        required: true,
                        hint: t("工序明细ID（items.get 的 ProcessRouteMatrixDetailID）"),
                    },
                    {
                        name: 'audit',
                        type: 'switch',
                        required: true,
                        hint: t("true=审核，false=取消审核"),
                    },
                ],
            },
            {id: 'form.cancel', label: t("关闭弹窗"), group: 'form', effect: 'action'},
        ],
        handlers: {
            'items.get': () => ({
                columns,
                rowKey: 'ProcessRouteMatrixDetailID',
                total: rows.length,
                rows: rows.map((row) => ({...row})),
                note: t("审核状态点一下即入库，没有保存按钮"),
            }),
            'items.audit': async (params) => {
                const rowId = toStringOrEmpty(params.rowId).trim();
                if (!rowId) throw new Error(t("需要 rowId：取 items.get 的 ProcessRouteMatrixDetailID"));
                return applyAudit(rowId, parseAuditFlag(params.audit));
            },
            'form.cancel': () => {
                if (!handleClose()) throw new Error(t("正在提交审核状态"));
                return t("已关闭弹窗");
            },
        },
        guide: {
            summary: t("逐行审核工艺路线矩阵的工序明细（勾选即生效）"),
            steps: [
                t("items.get 读工序明细与当前审核状态"),
                t("items.audit 传 rowId 和 audit：true 审核、false 取消审核"),
                t("form.cancel 关闭弹窗"),
            ],
            cautions: [
                t("审核状态点一下立即入库，没有保存按钮，也没有二次确认"),
                t("不要逐行 items.get：一次取完，按 ProcessRouteMatrixDetailID 定位要改的行"),
            ],
        },
    }), [applyAudit, auditedCount, columns, handleClose, matrixID, rows]);

    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t("工艺路线矩阵审核")}
            width={'80%'}
            onCancel={handleClose}
            footer={<Button onClick={handleClose}>{t("关闭")}</Button>}
            destroyOnHidden
            mask={{closable: false, blur: true}}
        >
            <Typography.Text type="secondary">
                {t("勾选「审核」会立即更新审核状态；其余列只读。")}
            </Typography.Text>
            <div style={{height: 480, marginTop: 12}}>
                <GridTable
                    ref={tableRef}
                    columns={PROCESS_ITEM_COLUMNS}
                    records={rows}
                    rowKey="ProcessRouteMatrixDetailID"
                    rowNumber={false}
                    widthMode="autoWidth"
                    editableFields={AUDIT_EDITABLE_FIELDS}
                    canEditCell={canEditCell}
                    cellTooltip={cellTooltip}
                    onCellValueChange={handleCellValueChange}
                    emptyTip={t("没有可审核的工序明细")}
                />
            </div>
        </Modal>
    );
};

export default ProcessRouteMatrixAudit;
