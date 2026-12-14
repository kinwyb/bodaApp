import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Form} from 'antd';
import type {RefObject} from 'react';
import {styleApi, type Style} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {GridTableApi} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {resolveViewPath} from '@/pages/registry';
import type {ViewPageProps} from '@/pages/types';
import {usePermission} from '@/store/permission-context';
import {useTabs} from '@/store/tabs';
import {toStringOrEmpty} from '@/utils';
import {createStyleListBridge, type StyleListBridgeContext} from './bridged';
import {useStyleListCommands} from './command';
import type {StyleListCommandContext} from './command';
import {StyleListView} from './list/StyleListView';
import {useStyleList} from './list/useStyleList';
import {CustomerPickerModal} from './models/CustomerPickerModal';
import {StyleDetailPage} from './models/StyleDetailPage';
import {
    defaultDateRange,
    PLMStyleDeletePowerID,
    PLMStyleEditPowerID,
    toStyleSearchValues,
    type StyleSearchValues,
    type StyleViewParams,
} from './types';
import './index.css';

/** 列表页没有表格：命令条的基础上下文需要一个空壳表格引用 */
const NO_TABLE = {current: null} as RefObject<GridTableApi | null>;

/**
 * 款式库列表（V0386_V0420_V0438）。
 *
 * 迁自旧站 `#/bangjiePLM/styleLibrary`：按创建日期 / 款号 / 名称 / 类型 / 季节 / 客户查询，
 * 结果是图片卡片（不是表格）：点卡片看详情、卡片上「编辑 / 删除」。
 *
 * 与旧站的差异只在表现层与页签模型：
 * - 「创建款式」从查询条左侧移到命令条第一个；
 * - 详情是独立页签（View 带 `<StyleID>` 后缀），可以同时开几张对照；
 * - 删除卡片后按当前条件重查，而不是本地 `splice`（分页 / 总数才是准的）。
 */
const StyleLibraryList: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {openView} = useTabs();
    const {hasButton} = usePermission();

    const state = useStyleList();
    const [form] = Form.useForm<StyleSearchValues>();
    const [customerOpen, setCustomerOpen] = useState(false);
    const reloadList = state.reload;

    /** 桥改的是 state.query，Form 的 store 不会跟着变；回填查询条，避免界面停在旧条件 */
    useEffect(() => {
        form.setFieldsValue(toStyleSearchValues(state.query));
    }, [form, state.query]);

    /** 当前页签属于哪个页面目录（详情用 `目录_<id>` 开新页签） */
    const baseView = useMemo(() => resolveViewPath(view) ?? view, [view]);
    const range = useMemo(() => defaultDateRange(), []);

    const openDetail = useCallback((record: Style, type: 'look' | 'edit') => {
        const styleID = toStringOrEmpty(record.StyleID);
        if (!styleID) return;
        const title = toStringOrEmpty(record.StyleCode) || t('款式详情');
        openView(`${baseView}_${styleID}`, {styleID, type}, {title});
    }, [baseView, openView, t]);

    const openCreate = useCallback(() => {
        openView(`${baseView}_add`, {type: 'add'}, {tabKey: `${baseView}_add`, title: t('创建款式')});
    }, [baseView, openView, t]);

    /** 纯执行删除：分身审批放行后直接走这里，不再弹确认框 */
    const performDelete = useCallback(async (record: Style) => {
        const styleID = toStringOrEmpty(record.StyleID);
        if (!styleID) throw new Error(t('这一条款式没有 StyleID，无法删除'));
        await styleApi.del(styleID);
        void message.success(t('删除成功'));
        await reloadList();
    }, [message, reloadList, t]);

    const remove = useCallback((record: Style) => {
        const styleID = toStringOrEmpty(record.StyleID);
        if (!styleID) return;
        modal.confirm({
            title: t('提示'),
            content: t('此操作将永久删除该款式，是否继续？'),
            okText: t('确定'),
            okType: 'danger',
            cancelText: t('取消'),
            onOk: async () => {
                try {
                    await performDelete(record);
                } catch (error) {
                    void message.error(ErrorMessage(error, t('删除失败')));
                    throw error;
                }
            },
        });
    }, [message, modal, performDelete, t]);

    const commandContext = useMemo<StyleListCommandContext>(() => ({
        message,
        modal,
        tableRef: NO_TABLE,
        openCreate,
        reload: reloadList,
    }), [message, modal, openCreate, reloadList]);

    const commands = useStyleListCommands(commandContext);

    /**
     * 屏幕上真正渲染出来的命令：CommandBar 会按 `menuCode` 判权限，桥的动作表必须同口径，
     * 否则无权的「创建款式」仍会出现在 agent 的 actions 里。
     */
    const visibleCommands = useMemo(
        () => commands.filter((item) => !item.menuCode || hasButton(item.menuCode)),
        [commands, hasButton],
    );

    /** 卡片上的「编辑 / 删除」：与命令条同一套按钮权限 */
    const canEdit = hasButton(PLMStyleEditPowerID);
    const canDelete = hasButton(PLMStyleDeletePowerID);

    const bridgeContext = useMemo<StyleListBridgeContext>(() => ({
        view,
        query: state.query,
        loading: state.loading,
        rows: state.rows,
        page: state.page,
        pageSize: state.pageSize,
        total: state.total,
        commands: visibleCommands,
        canEdit,
        canDelete,
        applyQuery: state.applyQuery,
        goPage: state.goPage,
        openDetail,
        removeStyle: remove,
        deleteStyle: performDelete,
    }), [view, state.query, state.loading, state.rows, state.page, state.pageSize, state.total,
        visibleCommands, canEdit, canDelete, state.applyQuery, state.goPage, openDetail, remove, performDelete]);
    const bridge = useMemo(() => createStyleListBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <>
            <StyleListView
                view={view}
                trail={trail}
                state={state}
                commands={visibleCommands}
                form={form}
                defaultDateRange={range}
                canEdit={canEdit}
                canDelete={canDelete}
                onOpen={openDetail}
                onRemove={remove}
                onPickCustomer={() => setCustomerOpen(true)}
            />
            <CustomerPickerModal
                open={customerOpen}
                onCancel={() => setCustomerOpen(false)}
                onSelect={(customer) => {
                    form.setFieldsValue({customer: toStringOrEmpty(customer.shortname)});
                    setCustomerOpen(false);
                }}
            />
        </>
    );
};

/**
 * V0386_V0420_V0438 PLM > 基础档案 > 款式库。
 *
 * 同一个 View 两种形态：没有参数是列表，带 `styleID` 或 `type=add` 是详情页签。
 * 详情与列表各自的桥分开注册（详情在 `models/StyleDetailPage.tsx`），
 * 与 V0387_V0427 报价单是同一套「列表 + 独立详情页签」约定。
 */
const StyleLibraryPage: React.FC<ViewPageProps> = (props) => {
    const params = props.params as StyleViewParams | undefined;
    const isDetail = Boolean(toStringOrEmpty(params?.styleID)) || params?.type === 'add';
    return isDetail
        ? <StyleDetailPage {...props} params={params ?? {type: 'add'}}/>
        : <StyleLibraryList {...props}/>;
};

export default StyleLibraryPage;
