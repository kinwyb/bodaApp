import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Spin} from 'antd';
import {dyDictApi} from '@/api';
import type {DyOrderList, DySimpleType} from '@/api/schemas/plm/dyOrder.ts';
import {CommandBar} from '@/components/CommandBar';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import type {FilterTableApi} from '@/components/grid-table';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {resolveViewPath} from '@/pages/registry';
import type {ViewPageProps} from '@/pages/types';
import {useAuth} from '@/store/auth-context';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {useDyOrderDetailCommands} from '../../command/detail';
import type {DyOrderDetailCommandContext} from '../../command/detailTypes';
import type {DyOrderDialogKind} from '../../types';
import {DyOrderDialogHost} from '../dialogs/DyOrderDialogHost';
import {useDyOrderDialogState} from '../dialogs/useDyOrderDialogState.ts';
import {createDyOrderDetailBridge, type DyOrderDetailBridgeContext} from './detailBridge';
import {DyOrderInfoMain} from './DyOrderInfoMain.tsx';
import {DyOrderInfoSide} from './DyOrderInfoSide.tsx';
import {useDyOrderDetail} from './useDyOrderDetail';
import './detail.css';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 打样单详情页签。
 *
 * 和列表（`views/V0386/V0387/V0388/index.tsx`）、表单弹窗（`models/form/DyOrderEdit.tsx`）
 * 平级的第三个页面视图，**不是列表页里的一个分支**：
 *
 * - 打开方式：列表双击行 → `openView('V0386_V0387_V0388_<单号>', {dyOrderID, dyBillCode})`。
 *   View 带单号后缀，`registry.resolveViewPath` 会按前缀解析回 V0388 目录，于是每个页签
 *   是一个独立实例，界面桥也各按完整 View 索引，互不覆盖；
 * - **页面上的按钮全部是 command**（见 `command/detail.ts`）：发布、编辑、复制、删除、派工、
 *   审核、签字、辅助功能、研发计划交期、指派TD、加急，加上详情自己的染色意见 / 更新辅料 /
 *   发起报价 / 打印 / 刷新 / 返回列表。
 *   它们作用于**当前这张单**，而不是列表的选中行；
 * - 返回列表只是切回列表页签，不销毁详情 —— 用户常在两张单之间来回看。
 *
 * 渲染、命令、桥都在这一层：内容区（单据头 + 记录）不再单独做一个 view 组件。
 */
export const DyOrderDetailPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {userInfo} = useAuth();
    const {openView} = useTabs();

    const dyOrderID = typeof params?.dyOrderID === 'string' ? params.dyOrderID : '';
    const dyBillCode = typeof params?.dyBillCode === 'string' ? params.dyBillCode : '';
    /** 列表页签的 View：本页 View 去掉单号后缀，交给 registry 解析比手工切字符串稳 */
    const listView = useMemo(() => resolveViewPath(view) ?? view, [view]);

    const data = useDyOrderDetail(dyOrderID);
    const dialogs = useDyOrderDialogState();
    const [simpleTypes, setSimpleTypes] = useState<DySimpleType[]>([]);

    /* 切回详情页签时重拉：列表页签上也可能改过这张单 */
    useReloadOnTabActivate(data.reload);

    /** 字典只给编辑/复制表单的下拉用，拿不到不影响查看与流转 */
    useEffect(() => {
        (async () => {
            try {
                const res = await dyDictApi.simpleType();
                setSimpleTypes(res.data ?? []);
            } catch {
                // 下拉空着，别的功能不受影响
            }
        })();
    }, []);

    /**
     * 详情 → 列表行的投影。
     *
     * 命令与弹窗都按 `DyOrderList` 写的（它们本来服务列表），把详情投影成同一形状，
     * 同一批命令工厂就能直接在详情页用，不用复制一份业务逻辑。
     *
     * `Status` 是列表专有字段（详情接口不返回）：用 `SubmitTime` 派生 ——
     * 后端「发布」时写发布时间，所以「有发布时间 = 已发布」。
     */
    const row = useMemo<DyOrderList | null>(() => {
        const d = data.detail;
        if (!d?.DyOrderID) return null;
        return {
            DyOrderID: d.DyOrderID,
            DyBillCode: d.DyBillCode,
            StyleCode: d.StyleCode,
            ProductName: d.ProductName,
            ProductType: d.ProductType,
            SimpleTypeID: d.SimpleTypeID,
            SimpleTypeName: d.SimpleTypeName,
            Customer: d.Customer,
            DiffcultyID: d.DiffcultyID,
            DiffcultyName: d.DiffcultyName,
            DyUser: d.DyUser,
            Ywy: d.Ywy,
            YwyNo: d.YwyNo,
            YwyDepartment: d.YwyDepartment,
            Qty: d.Qty,
            EndDate: d.EndDate,
            IsAudit: d.IsAudit,
            IsSign: d.IsSign,
            IsDispatch: d.IsDispatch,
            IsLast: d.IsLast,
            OrderCode: d.OrderCode,
            MLName: d.MLName,
            WorkPlace: d.WorkPlace,
            CreateTime: d.CreateTime,
            SubmitTime: d.SubmitTime,
            Status: d.SubmitTime ? 1 : 0,
        };
    }, [data.detail]);

    const backToList = useCallback(() => {
        openView(listView);
    }, [openView, listView]);

    const print = useCallback(() => {
        if (!data.detail) return;
        // 等一帧，确保打印态（@media print）的布局先算好
        window.requestAnimationFrame(() => window.print());
    }, [data.detail]);

    /** 单行弹窗：目标就是当前这张单（详情没有「勾选集合」这回事） */
    const openDialog = useCallback((kind: DyOrderDialogKind) => {
        if (!row) {
            void message.warning(t("这张单的详情还没加载完"));
            return;
        }
        if (kind === 'assignTD') {
            dialogs.openBatchDialog(kind, [row]);
            return;
        }
        dialogs.openDialog(kind, row);
    }, [row, message, dialogs.openDialog, dialogs.openBatchDialog]);

    /** 详情没有表格控件；`tableRef` 只是命令上下文的必填项，这些命令不读它 */
    const tableRef = useRef<FilterTableApi | null>(null);

    const commandContext = useMemo<DyOrderDetailCommandContext>(
        () => ({
            message,
            modal,
            activeRow: row,
            hasSelection: Boolean(row),
            getSelectedRows: () => (row ? [row] : []),
            rows: row ? [row] : [],
            userInfo,
            tableRef,
            reload: data.reload,
            openForm: dialogs.openForm,
            openDialog,
            back: backToList,
            print,
        }),
        [message, modal, row, userInfo, data.reload, dialogs.openForm, openDialog, backToList, print],
    );
    const commands = useDyOrderDetailCommands(commandContext);

    /** 弹窗保存后：关窗 + 重拉这张单（状态与记录表都要立刻变） */
    const handleDialogSaved = useCallback(() => {
        dialogs.closeDialog();
        void data.reload();
    }, [dialogs.closeDialog, data.reload]);

    const handleFormSaved = useCallback(() => {
        dialogs.closeForm();
        void data.reload();
    }, [dialogs.closeForm, data.reload]);

    const bridgeContext = useMemo<DyOrderDetailBridgeContext>(
        () => ({
            view,
            title: dyBillCode || dyOrderID,
            detail: data.detail,
            boardRecords: data.boardRecords,
            tdRecords: data.tdRecords,
            customerRecords: data.customerRecords,
            errorRecords: data.errorRecords,
            error: data.error,
            commands,
        }),
        [
            view, dyBillCode, dyOrderID, data.detail,
            data.boardRecords, data.tdRecords, data.customerRecords, data.errorRecords,
            data.error, commands,
        ],
    );
    const bridge = useMemo(() => createDyOrderDetailBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    /** 面包屑：详情没有自己的菜单节点，追加一项把「在看哪一张单」写在层级里 */
    const breadcrumb = useMemo(
        () => [...(trail ?? []), {view, name: `${t('单据详情')} ${dyBillCode || dyOrderID}`}],
        [trail, view, dyBillCode, dyOrderID],
    );

    const productTypes = useMemo(
        () => (data.detail?.ProductType ? [String(data.detail.ProductType)] : []),
        [data.detail],
    );

    return (
        <>
            <div className="page-container page-fill">
                <PageBreadcrumb trail={breadcrumb}/>
                <CommandBar view={view} items={commands}/>
                <div style={{flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', marginTop: 10}}>
                    <Spin spinning={data.loading}>
                        {data.detail
                            ? (
                                <div className="dy-detail">
                                    <DyOrderInfoMain detail={data.detail}/>
                                    <DyOrderInfoSide
                                        detail={data.detail}
                                        boardRecords={data.boardRecords}
                                        tdRecords={data.tdRecords}
                                        customerRecords={data.customerRecords}
                                        errorRecords={data.errorRecords}
                                    />
                                </div>
                            )
                            : <div style={{padding: 24, color: '#9ca3af'}}>{t("暂无数据")}</div>}
                    </Spin>
                </div>
            </div>
            <DyOrderDialogHost
                view={view}
                dialogs={dialogs}
                simpleTypes={simpleTypes}
                productTypes={productTypes}
                onDialogSaved={handleDialogSaved}
                onFormSaved={handleFormSaved}
            />
        </>
    );
};
