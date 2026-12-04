import React, {useCallback, useMemo, useRef, useState} from 'react';
import {Alert, App, Spin} from 'antd';
import type {SewProcessWork} from '@/api';
import {CommandBar} from '@/components/CommandBar';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import type {GridTableApi} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {resolveViewPath} from '@/pages/registry';
import type {ViewPageProps} from '@/pages/types';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {useSewProcessWorkDetailCommands} from '../../command/detail';
import type {SewProcessWorkDetailContext} from '../../command/types';
import type {SewProcessWorkFormApi, SewProcessWorkViewParams, StepRow} from '../../types';
import {PasteStepModal} from '../dialogs/PasteStepModal';
import {PreviewModal} from '../dialogs/PreviewModal';
import {
    createSewProcessWorkDetailBridge,
    type SewProcessWorkDetailBridgeContext,
} from './detailBridge';
import {SewProcessWorkForm} from './SewProcessWorkForm';
import {useSewProcessWorkDetail} from './useSewProcessWorkDetail';

/**
 * 缝制工序详情页签。
 *
 * 打开方式：列表双击行 → `openView('V0386_V0389_V0392_<单据编码>', {sewProcessWorkID, styleCode})`；
 * 列表「复制」进来时 params.copy=true，保存会清主键、由后端新建一张单。
 */
export const SewProcessWorkDetailPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {openView} = useTabs();
    const {t} = usePageI18n(view);
    const viewParams = params as SewProcessWorkViewParams | undefined;
    const processID = viewParams?.sewProcessWorkID ?? '';
    const styleCode = viewParams?.styleCode ?? '';
    const copyMode = Boolean(viewParams?.copy);
    const listView = useMemo(() => resolveViewPath(view) ?? view, [view]);

    const data = useSewProcessWorkDetail(processID);
    const formRef = useRef<SewProcessWorkFormApi | null>(null);
    /** 详情页没有 GridTable 列表，但命令上下文的框架能力要求这个字段 */
    const tableRef = useRef<GridTableApi | null>(null);
    /** 复制进来的新单直接进编辑态：用户改完就能保存，不必再点一次「编辑」 */
    const [editing, setEditing] = useState(copyMode);
    const [formVersion, setFormVersion] = useState(0);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewRows, setPreviewRows] = useState<StepRow[]>([]);
    const [pasteOpen, setPasteOpen] = useState(false);

    useReloadOnTabActivate(data.reload);

    const row = useMemo<SewProcessWork | null>(() => {
        if (!data.detail) return null;
        return {
            SewProcessWorkID: String(data.detail.SewProcessWorkID ?? processID),
            StyleCode: String(data.detail.StyleCode ?? ''),
            ProductName: String(data.detail.ProductName ?? ''),
            SewProcessWorkName: String(data.detail.SewProcessWorkName ?? ''),
        };
    }, [data.detail, processID]);

    const back = useCallback(() => openView(listView), [openView, listView]);

    const reload = data.reload;
    const save = useCallback(async () => {
        if (!formRef.current) throw new Error(t('表单还没加载完'));
        await formRef.current.save();
        await reload();
    }, [reload, t]);

    const cancelEdit = useCallback(() => {
        setEditing(false);
        setFormVersion((version) => version + 1);
    }, []);

    const openPreview = useCallback(() => {
        setPreviewRows(formRef.current?.allRows() ?? []);
        setPreviewOpen(true);
    }, []);
    const openPaste = useCallback(() => setPasteOpen(true), []);

    const commandContext = useMemo<SewProcessWorkDetailContext>(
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
            openPreview,
            openPaste,
        }),
        [message, modal, tableRef, row, reload, back, save, editing, cancelEdit, openPreview, openPaste],
    );
    const commands = useSewProcessWorkDetailCommands(commandContext);

    const bridgeContext = useMemo<SewProcessWorkDetailBridgeContext>(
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
    const bridge = useMemo(() => createSewProcessWorkDetailBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    const breadcrumb = useMemo(
        () => [
            ...(trail ?? []),
            {
                view,
                name: `${t(copyMode ? '缝制工序详情（复制）' : '缝制工序详情')} ${styleCode || processID}`,
            },
        ],
        [trail, view, copyMode, styleCode, processID, t],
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
                            <SewProcessWorkForm
                                key={`${processID}:${formVersion}`}
                                ref={formRef}
                                view={view}
                                detail={data.detail}
                                editing={editing}
                                copyMode={copyMode}
                            />
                        )
                        : null}
                </Spin>
            </div>
            <PreviewModal
                view={view}
                open={previewOpen}
                rows={previewRows}
                onClose={() => setPreviewOpen(false)}
            />
            <PasteStepModal
                view={view}
                open={pasteOpen}
                onClose={() => setPasteOpen(false)}
                onConfirm={async (id) => {
                    if (!formRef.current) throw new Error(t('表单还没加载完'));
                    await formRef.current.copyFrom(id);
                    setPasteOpen(false);
                }}
            />
        </div>
    );
};
