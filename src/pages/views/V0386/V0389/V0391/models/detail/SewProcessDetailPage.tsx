import React, {useCallback, useMemo, useRef, useState} from 'react';
import {Alert, App, Spin} from 'antd';
import type {SewProcess} from '@/api';
import {CommandBar} from '@/components/CommandBar';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import type {GridTableApi} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {resolveViewPath} from '@/pages/registry';
import type {ViewPageProps} from '@/pages/types';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {useSewProcessDetailCommands} from '../../command/detail';
import type {SewProcessDetailContext} from '../../command/types';
import type {SewProcessFormApi, SewProcessViewParams} from '../../types';
import {CopyProcessModal} from '../dialogs/CopyProcessModal';
import {SewProcessForm} from './SewProcessForm';
import {
    createSewProcessDetailBridge,
    type SewProcessDetailBridgeContext,
} from './detailBridge';
import {useSewProcessDetail} from './useSewProcessDetail';

/**
 * 缝制工艺详情页签。
 *
 * 打开方式：列表双击行 → `openView('V0386_V0389_V0391_<工艺ID>', {sewProcessID, styleCode})`。
 * View 带 ID 后缀，`registry.resolveViewPath` 逐级解析回 V0391 目录，
 * 所以每张工艺是一个独立实例，可以同时开几张对照。
 */
export const SewProcessDetailPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {openView} = useTabs();
    const {t} = usePageI18n(view);
    const viewParams = params as SewProcessViewParams | undefined;
    const processID = viewParams?.sewProcessID ?? '';
    const styleCode = viewParams?.styleCode ?? '';
    const listView = useMemo(() => resolveViewPath(view) ?? view, [view]);

    const data = useSewProcessDetail(processID);
    const formRef = useRef<SewProcessFormApi | null>(null);
    /** 详情页没有 GridTable 列表，但命令上下文的框架能力要求这个字段 */
    const tableRef = useRef<GridTableApi | null>(null);
    /** 详情默认只读；命令条那一个按钮在「编辑 / 保存」之间切换 */
    const [editing, setEditing] = useState(false);
    /** 取消编辑时换一个 key 重挂表单，用已加载的 detail 重新铺字段与明细 */
    const [formVersion, setFormVersion] = useState(0);
    const [copyOpen, setCopyOpen] = useState(false);

    useReloadOnTabActivate(data.reload);

    const row = useMemo<SewProcess | null>(() => {
        if (!data.detail) return null;
        return {
            SewProcessID: String(data.detail.SewProcessID ?? processID),
            StyleCode: String(data.detail.StyleCode ?? ''),
            ProductName: String(data.detail.ProductName ?? ''),
            SewProcessName: String(data.detail.SewProcessName ?? ''),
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

    const commandContext = useMemo<SewProcessDetailContext>(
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
        [message, modal, tableRef, row, reload, back, save, editing, cancelEdit, openCopy],
    );
    const commands = useSewProcessDetailCommands(commandContext);

    const bridgeContext = useMemo<SewProcessDetailBridgeContext>(
        () => ({
            view,
            title: styleCode || processID,
            detail: data.detail,
            error: data.error,
            editing,
            commands,
            form: () => formRef.current,
        }),
        [view, styleCode, processID, data.detail, data.error, editing, commands],
    );
    const bridge = useMemo(() => createSewProcessDetailBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    const breadcrumb = useMemo(
        () => [...(trail ?? []), {view, name: `${t('缝制工艺详情')} ${styleCode || processID}`}],
        [trail, view, styleCode, processID, t],
    );

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={breadcrumb}/>
            <CommandBar view={view} items={commands}/>
            <div style={{flex: 1, minHeight: 0, overflow: 'auto', marginTop: 10}}>
                {data.error
                    ? <Alert type="error" showIcon message={data.error} style={{marginBottom: 12}}/>
                    : null}
                <Spin spinning={data.loading}>
                    {data.detail
                        ? (
                            <SewProcessForm
                                key={`${processID}:${formVersion}`}
                                ref={formRef}
                                view={view}
                                detail={data.detail}
                                editing={editing}
                            />
                        )
                        : null}
                </Spin>
            </div>
            <CopyProcessModal
                view={view}
                open={copyOpen}
                styleCode={styleCode || String(data.detail?.StyleCode ?? '')}
                currentID={processID}
                onClose={() => setCopyOpen(false)}
                onCopy={async (id) => {
                    if (!formRef.current) throw new Error(t('表单还没加载完'));
                    await formRef.current.copyMaterialsFrom(id);
                    setCopyOpen(false);
                }}
            />
        </div>
    );
};
