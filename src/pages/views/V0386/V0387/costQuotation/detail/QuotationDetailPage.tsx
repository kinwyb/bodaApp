import React, {type RefObject, useCallback, useMemo, useRef, useState} from 'react';
import {Alert, App, Spin} from 'antd';
import type {QuotationMode} from '@/api';
import {quotationApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import type {FilterTableApi} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {resolveViewPath} from '@/pages/registry';
import type {ViewPageProps} from '@/pages/types';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {QuotationForm} from '../QuotationForm';
import type {QuotationDetailContext, QuotationFormApi, QuotationViewParams} from '../types';
import {useQuotationDetailCommands} from './detailCommands';
import {createQuotationDetailBridge, type QuotationDetailBridgeContext} from './detailBridge';
import {useQuotationDetail} from './useQuotationDetail';

type Props = ViewPageProps & {mode: QuotationMode};

/** 详情页没有主表，命令上下文的表格引用给一个空壳 */
const NO_TABLE: RefObject<FilterTableApi | null> = {current: null};

/**
 * 报价详情页签（销售 / 财务共用同一个组件，靠 `mode` 选接口与按钮）。
 *
 * 打开方式：列表双击行 → `openView('<列表 View>_<CostID>', {costID})`。
 * View 带 ID 后缀，`registry.resolveViewPath` 逐级解析回页面目录，
 * 所以每张报价单是独立实例：能同时开几张对照，界面桥也按完整 View 分域。
 */
export const QuotationDetailPage: React.FC<Props> = ({mode, view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {openView} = useTabs();
    const {t} = usePageI18n(view);
    const viewParams = params as QuotationViewParams | undefined;
    const costID = viewParams?.costID ?? '';
    const listView = useMemo(() => resolveViewPath(view) ?? view, [view]);

    const data = useQuotationDetail(mode, costID);
    const formRef = useRef<QuotationFormApi | null>(null);
    /** 详情默认只读；命令条那一个按钮在「编辑 / 保存」之间切换 */
    const [editing, setEditing] = useState(false);
    /** 取消编辑时换一个 key 重挂表单，用已加载的 detail 重新铺字段与明细 */
    const [formVersion, setFormVersion] = useState(0);

    useReloadOnTabActivate(data.reload);

    const reload = data.reload;
    const back = useCallback(() => openView(listView), [openView, listView]);

    const save = useCallback(async () => {
        if (!formRef.current) throw new Error(t('表单还没加载完'));
        await formRef.current.save();
        await reload();
    }, [reload, t]);

    const cancelEdit = useCallback(() => {
        setEditing(false);
        setFormVersion((version) => version + 1);
    }, []);

    /** 提交 / 收回（销售报价）：成功后回读整单，界面上的状态位跟着变 */
    const check = useCallback(async (isCheck: boolean) => {
        if (!costID) throw new Error(t('缺少报价单 ID'));
        if (data.detail?.IsAudit) {
            throw new Error(isCheck ? t('已审核，不允许提交') : t('已审核，不允许收回提交'));
        }
        if (isCheck && data.detail?.IsCheck) throw new Error(t('已提交过了'));
        if (!isCheck && !data.detail?.IsCheck) throw new Error(t('未提交过，无法收回'));
        try {
            await quotationApi.check(costID, isCheck);
            void message.success(isCheck ? t('提交财务成功') : t('收回提交成功'));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, t('操作失败'));
            void message.error(text);
            throw new Error(text);
        }
    }, [costID, data.detail?.IsAudit, data.detail?.IsCheck, message, reload, t]);

    /** 审核 / 取消审核 */
    const audit = useCallback(async (isAudit: boolean) => {
        if (!costID) throw new Error(t('缺少报价单 ID'));
        if (isAudit && data.detail?.IsAudit) throw new Error(t('已审核过了'));
        if (!isAudit && !data.detail?.IsAudit) throw new Error(t('未审核，无法取消'));
        if (isAudit && !data.detail?.IsCheck) throw new Error(t('未提交，不允许审核'));
        try {
            await quotationApi.audit(mode, costID, isAudit);
            void message.success(t('操作成功'));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, t('操作失败'));
            void message.error(text);
            throw new Error(text);
        }
    }, [costID, data.detail?.IsAudit, data.detail?.IsCheck, message, mode, reload, t]);

    const commandContext = useMemo<QuotationDetailContext>(() => ({
        message,
        modal,
        tableRef: NO_TABLE,
        mode,
        detail: data.detail,
        reload,
        back,
        save,
        editing,
        setEditing,
        cancelEdit,
        check,
        audit,
    }), [audit, back, cancelEdit, check, data.detail, editing, message, modal, mode, reload, save]);

    const commands = useQuotationDetailCommands(commandContext);

    const bridgeContext = useMemo<QuotationDetailBridgeContext>(() => ({
        view,
        mode,
        detail: data.detail,
        editing,
        rows: () => formRef.current?.rows() ?? null,
        tables: () => formRef.current?.tables() ?? null,
        setOrder: (patch) => formRef.current?.setOrder(patch) ?? false,
        commands,
        error: data.error,
    }), [commands, data.detail, data.error, editing, mode, view]);
    const bridge = useMemo(() => createQuotationDetailBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    const breadcrumb = useMemo(
        () => [...(trail ?? []), {view, name: `${mode === 'sale' ? t('销售报价') : t('财务报价')} ${costID}`}],
        [costID, mode, t, trail, view],
    );

    let content: React.ReactNode = null;
    if (data.error) {
        content = <Alert type="error" showIcon message={data.error}/>;
    } else if (data.detail) {
        content = (
            <Spin spinning={data.loading}>
                <QuotationForm
                    key={`${costID}:${formVersion}`}
                    mode={mode}
                    view={view}
                    detail={data.detail}
                    editing={editing}
                />
            </Spin>
        );
    } else if (data.loading) {
        content = (
            <div style={{
                flex: 1,
                minHeight: 240,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
            }}>
                <Spin size="large"/>
                <span style={{color: '#8c8c8c'}}>{t('加载中…')}</span>
            </div>
        );
    }

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={breadcrumb}/>
            <CommandBar view={view} items={commands}/>
            <div style={{flex: 1, minHeight: 0, overflow: 'auto', marginTop: 10, display: 'flex', flexDirection: 'column'}}>
                {content}
            </div>
        </div>
    );
};
