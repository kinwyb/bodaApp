import React, {useCallback, useMemo, useRef, useState} from 'react';
import {App, Spin} from 'antd';
import type {KnitProcess} from '@/api';
import {CommandBar} from '@/components/CommandBar';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import type {GridTableApi} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {resolveViewPath} from '@/pages/registry';
import type {ViewPageProps} from '@/pages/types';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import type {KnitProcessFormApi, KnitProcessViewParams} from '../../types';
import {useKnitProcessDetailCommands} from '../../command/detail';
import type {KnitProcessDetailContext} from '../../command/types';
import {CopyProcessModal} from '../dialogs/CopyProcessModal';
import {createKnitProcessDetailBridge, type KnitProcessDetailBridgeContext} from './detailBridge';
import {KnitProcessForm} from './KnitProcessForm';
import {useKnitProcessDetail} from './useKnitProcessDetail';

/**
 * 织造工艺详情页签。
 *
 * 打开方式：列表双击行 → `openView('V0386_V0389_V0390_<工艺ID>', {knitProcessID, ...})`。
 * View 带 ID 后缀，`registry.resolveViewPath` 逐级解析回 V0390 目录，
 * 所以每张工艺是一个独立实例：可以同时开几张对照，界面桥也按完整 View 分域。
 */
export const KnitProcessDetailPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {openView} = useTabs();
    const {t} = usePageI18n(view);
    const viewParams = params as KnitProcessViewParams | undefined;
    const processID = viewParams?.knitProcessID ?? '';
    const styleCode = viewParams?.styleCode ?? '';
    const listView = useMemo(() => resolveViewPath(view) ?? view, [view]);

    const data = useKnitProcessDetail(processID);
    const formRef = useRef<KnitProcessFormApi | null>(null);
    const tableRef = useRef<GridTableApi | null>(null);
    /** 详情默认只读；命令条那一个按钮在「编辑 / 保存」之间切换 */
    const [editing, setEditing] = useState(false);
    /** 取消编辑时换一个 key 重挂表单，用已加载的 detail 重新铺字段与明细 */
    const [formVersion, setFormVersion] = useState(0);
    const [copyOpen, setCopyOpen] = useState(false);

    useReloadOnTabActivate(data.reload);

    const row = useMemo<KnitProcess | null>(() => {
        if (!data.detail) return null;
        return {
            KnitProcessID: String(data.detail.KnitProcessID ?? processID),
            StyleCode: String(data.detail.StyleCode ?? ''),
            ProductName: String(data.detail.ProductName ?? ''),
            ProgramName: String(data.detail.ProgramName ?? ''),
            KnitProcessName: String(data.detail.KnitProcessName ?? ''),
        };
    }, [data.detail, processID]);

    const back = useCallback(() => openView(listView), [openView, listView]);

    const reload = data.reload;
    const save = useCallback(async () => {
        if (!formRef.current) throw new Error(t('表单还没加载完'));
        await formRef.current.save();
        await reload();
    }, [reload, t]);

    const openCopy = useCallback(() => setCopyOpen(true), []);
    const cancelEdit = useCallback(() => {
        setEditing(false);
        setFormVersion((version) => version + 1);
    }, []);

    const commandContext = useMemo<KnitProcessDetailContext>(
        () => ({
            message,
            modal,
            tableRef,
            row,
            reload,
            back,
            save,
            editing,
            setEditing,
            cancelEdit,
            openCopy,
        }),
        [message, modal, row, reload, back, save, editing, setEditing, cancelEdit, openCopy],
    );
    const commands = useKnitProcessDetailCommands(commandContext);

    const bridgeContext = useMemo<KnitProcessDetailBridgeContext>(
        () => ({
            view,
            title: styleCode || processID,
            detail: data.detail,
            sizeSpecs: () => formRef.current?.sizeSpecs() ?? [],
            materials: () => formRef.current?.materials() ?? [],
            editing,
            sizeSpecTable: () => formRef.current?.sizeSpecTable() ?? null,
            materialTable: () => formRef.current?.materialTable() ?? null,
            error: data.error,
            commands,
        }),
        [view, styleCode, processID, data.detail, data.error, commands, editing],
    );
    const bridge = useMemo(() => createKnitProcessDetailBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    const breadcrumb = useMemo(
        () => [...(trail ?? []), {view, name: `${t('织造工艺详情')} ${styleCode || processID}`}],
        [trail, view, styleCode, processID, t],
    );

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={breadcrumb}/>
            <CommandBar view={view} items={commands}/>
            <div style={{flex: 1, minHeight: 0, overflow: 'auto', marginTop: 10}}>
                <Spin spinning={data.loading}>
                    {data.detail
                        ? (
                            <KnitProcessForm
                                key={`${processID}:${formVersion}`}
                                ref={formRef}
                                view={view}
                                detail={data.detail}
                                editing={editing}
                                onSaved={() => void data.reload()}
                            />
                        )
                        : null}
                </Spin>
            </div>
            <CopyProcessModal
                open={copyOpen}
                styleCode={styleCode || String(data.detail?.StyleCode ?? '')}
                currentID={processID}
                onClose={() => setCopyOpen(false)}
                onCopy={(id) => {
                    setCopyOpen(false);
                    void formRef.current?.copyFrom(id);
                }}
            />
        </div>
    );
};
