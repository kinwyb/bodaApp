import {CopyOutlined, DeleteOutlined, DownloadOutlined, EyeOutlined, PlusOutlined} from '@ant-design/icons';
import {quotationApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {useCommands} from '@/components/commands';
import {createPageTranslator} from '@/i18n';
import {downloadBlob, toStringOrEmpty} from '@/utils';
import type {QuotationListContext, QuotationListFactory} from './types';

const t = createPageTranslator('V0386_V0387_V0427');

/** 查看：打开详情页签（与双击行等价） */
const viewCommand: QuotationListFactory = ({activeRow, openDetail, message}) => ({
    key: 'view',
    label: t('查看'),
    icon: <EyeOutlined/>,
    disabled: !activeRow,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t('请先选中一条'));
            return;
        }
        openDetail(activeRow);
    },
});

/** 自制报价（只有销售报价有） */
const createCommand: QuotationListFactory = ({mode, openCreate}) => (
    mode === 'sale'
        ? {
            key: 'create',
            label: t('自制报价'),
            icon: <PlusOutlined/>,
            dividerBefore: true,
            menuCode: '0363B644-77F8-4705-AE5A-23FE0BFC2AEA',
            onClick: () => openCreate('custom'),
        }
        : []
);

/** 复制报价（只有销售报价有）：选中一条，把它的明细套到新单 */
const copyCommand: QuotationListFactory = ({mode, activeRow, openCreate, message}) => (
    mode === 'sale'
        ? {
            key: 'copy',
            label: t('复制报价'),
            icon: <CopyOutlined/>,
            disabled: !activeRow,
            menuCode: '614821D7-1740-40A5-B8ED-F27EC964CD9A',
            onClick: () => {
                if (!activeRow) {
                    void message.warning(t('请先选中一条'));
                    return;
                }
                openCreate('copy');
            },
        }
        : []
);

/** 导出总结 Excel：按当前列表查询的创建日期范围生成 */
const exportCommand: QuotationListFactory = ({mode, query, message}) => {
    const run = async (): Promise<string> => {
        const file = await quotationApi.exportSummary(
            mode,
            toStringOrEmpty(query.CreateStartDate),
            toStringOrEmpty(query.CreateEndDate),
        );
        downloadBlob(file.blob, file.filename);
        return t('导出成功');
    };
    return {
        key: 'export',
        label: t('导出'),
        icon: <DownloadOutlined/>,
        dividerBefore: true,
        onClick: () => {
            const hide = message.loading(t('正在导出…'), 0);
            void run()
                .then((text) => {
                    void message.success(text);
                })
                .catch((error: unknown) => {
                    void message.error(ErrorMessage(error, t('导出失败')));
                })
                .finally(hide);
        },
        execute: run,
    };
};

/**
 * 删除 / 驳回。
 *
 * 销售报价叫「删除」，财务报价叫「驳回」—— 调的是各自的 del 接口，语义都是让这张单不再参与流程。
 */
const deleteCommand: QuotationListFactory = ({mode, activeRow, message, modal, reload}) => {
    const execute = async () => {
        if (!activeRow) throw new Error(t('请先选中一条'));
        // 分身审批会直接走 execute，前置校验必须和按钮点击完全一致
        if (mode === 'sale' && activeRow.IsCheck) throw new Error(t('报价已确认提交，不能删除'));
        await quotationApi.del(mode, String(activeRow.CostID ?? ''));
        void message.success(mode === 'sale' ? t('删除成功') : t('驳回成功'));
        await reload();
    };
    return {
        key: 'delete',
        label: mode === 'sale' ? t('删除') : t('驳回'),
        icon: <DeleteOutlined/>,
        danger: true,
        disabled: !activeRow,
        dividerBefore: true,
        waitConfirm: true,
        menuCode: mode === 'sale' ? '3E625A3B-A64D-4C7F-8254-370500F75F96' : '847CF6E7-3811-419C-AB34-C59F1D2D0B2B',
        onClick: () => {
            if (!activeRow) {
                void message.warning(t('请先选中一条'));
                return;
            }
            // 销售报价提交后不允许删（旧站 deletData 的校验）
            if (mode === 'sale' && activeRow.IsCheck) {
                void message.error(t('报价已确认提交，不能删除'));
                return;
            }
            modal.confirm({
                title: mode === 'sale' ? t('删除报价') : t('驳回报价'),
                content: t('确定处理报价单 {code} 吗？', {vars: {code: String(activeRow.StyleCode || activeRow.CostID || '')}}),
                okText: mode === 'sale' ? t('删除') : t('驳回'),
                okButtonProps: {danger: true},
                cancelText: t('取消'),
                onOk: async () => {
                    await execute().catch((error: unknown) => {
                        void message.error(ErrorMessage(error, t('操作失败')));
                    });
                },
            });
        },
        execute,
        describeApproval: () => {
            if (!activeRow) return null;
            const code = String(activeRow.StyleCode || activeRow.CostID || '');
            return {
                title: mode === 'sale' ? t('删除报价') : t('驳回报价'),
                summary: t('确定处理报价单 {code} 吗？', {vars: {code}}),
                danger: true,
                target: {
                    CostID: String(activeRow.CostID ?? ''),
                    StyleCode: String(activeRow.StyleCode ?? ''),
                },
            };
        },
    };
};

const COMMANDS: QuotationListFactory[] = [viewCommand, createCommand, copyCommand, exportCommand, deleteCommand];

export function useQuotationListCommands(context: QuotationListContext) {
    return useCommands(context, COMMANDS);
}
