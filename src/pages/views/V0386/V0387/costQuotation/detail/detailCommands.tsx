import {
    ArrowLeftOutlined,
    CloseOutlined,
    DownloadOutlined,
    EditOutlined,
    RollbackOutlined,
    SafetyCertificateOutlined,
    SaveOutlined,
    SendOutlined,
    UndoOutlined,
} from '@ant-design/icons';
import {quotationApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {useCommands} from '@/components/commands';
import {createPageTranslator} from '@/i18n';
import {downloadBlob, toStringOrEmpty} from '@/utils';
import type {QuotationDetailContext, QuotationDetailFactory} from '../types';

const t = createPageTranslator('V0386_V0387_V0427');

/**
 * 详情命令条（销售 / 财务共用）。
 *
 * 「编辑 / 保存」是同一个按钮：默认只读，点一下放开表单与所有明细表；
 * 再点一下提交，保存成功才退回只读。校验失败留在编辑态，用户改完接着存。
 *
 * 审核 / 取消审核、提交 / 收回都**平铺**成独立按钮（旧站是 split-button 折进下拉）：
 * 命令本来就不多，折起来反而多一次点击；当前不适用的那个用 disabled 表达。
 *
 * 提交 / 收回只有销售报价有（财务报价从销售单生成，不经这一步）。
 */
const editCommand: QuotationDetailFactory = ({editing, setEditing, save, message, detail, mode}) => ({
    key: 'edit',
    label: editing ? t('保存') : t('编辑'),
    icon: editing ? <SaveOutlined/> : <EditOutlined/>,
    type: 'primary',
    dividerBefore: true,
    // 销售报价提交后不允许改（旧站 saveYFData 的校验）
    disabled: !editing && mode === 'sale' && Boolean(detail?.IsCheck),
    menuCode: mode === 'sale' ? 'CD067691-9169-4BEE-861F-4C85FF002AC5' : 'B815EE0A-2940-4690-9536-480F92361DF2',
    onClick: () => {
        if (!editing) {
            setEditing(true);
            return;
        }
        void save()
            .then(() => setEditing(false))
            .catch((error: unknown) => {
                void message.error(error instanceof Error ? error.message : String(error));
            });
    },
});

/** 取消编辑：只在编辑态出现；丢弃本地改动，不调保存接口 */
const cancelEditCommand: QuotationDetailFactory = ({editing, cancelEdit, mode}) => (
    editing
        ? {
            key: 'cancelEdit',
            label: t('取消编辑'),
            icon: <CloseOutlined/>,
            menuCode: mode === 'sale' ? 'CD067691-9169-4BEE-861F-4C85FF002AC5' : 'B815EE0A-2940-4690-9536-480F92361DF2',
            onClick: cancelEdit,
        }
        : []
);

const backCommand: QuotationDetailFactory = ({back}) => ({
    key: 'back',
    label: t('返回列表'),
    icon: <ArrowLeftOutlined/>,
    onClick: back,
});

/** 导出：只有销售报价有，按当前报价单 ID 生成 Excel */
const exportExcelCommand: QuotationDetailFactory = ({mode, detail, message}) => {
    if (mode !== 'sale') return [];
    const costID = toStringOrEmpty(detail?.CostID);
    const run = async (): Promise<string> => {
        if (!costID) throw new Error(t('缺少报价单 ID'));
        const file = await quotationApi.exportExcel(costID);
        downloadBlob(file.blob, file.filename);
        return t('导出成功');
    };
    return {
        key: 'exportExcel',
        label: t('导出'),
        icon: <DownloadOutlined/>,
        dividerBefore: true,
        disabled: !costID,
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

/** 审核 / 取消审核：两个平级按钮，按 IsAudit 互斥禁用；审核还要求已提交 */
const auditCommand: QuotationDetailFactory = ({detail, audit, message, mode}) => {
    const audited = Boolean(detail?.IsAudit);
    const checked = Boolean(detail?.IsCheck);
    const run = (next: boolean) => {
        void audit(next).catch((error: unknown) => {
            void message.error(error instanceof Error ? error.message : String(error));
        });
    };
    const menuCode = mode === 'sale' ? 'C0943E54-FD00-498E-B013-821C3E319B28' : '3B55DF20-777B-4C9F-A039-5BE43D0B2954';
    return [
        {
            key: 'audit',
            label: t('审核'),
            icon: <SafetyCertificateOutlined/>,
            dividerBefore: true,
            disabled: audited || !checked,
            menuCode: menuCode,
            onClick: () => run(true),
        },
        {
            key: 'auditCancel',
            label: t('取消审核'),
            icon: <RollbackOutlined/>,
            disabled: !audited,
            menuCode: menuCode,
            onClick: () => run(false),
        },
    ];
};

/** 提交 / 收回：只有销售报价有；审核后不能再提交或收回 */
const checkCommand: QuotationDetailFactory = ({mode, detail, check, message}) => {
    if (mode !== 'sale') return [];
    const checked = Boolean(detail?.IsCheck);
    const audited = Boolean(detail?.IsAudit);
    const run = (next: boolean) => {
        void check(next).catch((error: unknown) => {
            void message.error(error instanceof Error ? error.message : String(error));
        });
    };
    const menuCode = 'A448D973-606A-4C1D-A57A-5DF6D6C0BB52'
    return [
        {
            key: 'check',
            label: t('提交'),
            icon: <SendOutlined/>,
            dividerBefore: true,
            disabled: checked || audited,
            menuCode: menuCode,
            onClick: () => run(true),
        },
        {
            key: 'checkCancel',
            label: t('收回提交'),
            icon: <UndoOutlined/>,
            disabled: !checked || audited,
            menuCode: menuCode,
            onClick: () => run(false),
        },
    ];
};

const COMMANDS: QuotationDetailFactory[] = [
    backCommand,
    editCommand,
    cancelEditCommand,
    auditCommand,
    checkCommand,
    exportExcelCommand,
];

export function useQuotationDetailCommands(context: QuotationDetailContext) {
    return useCommands(context, COMMANDS);
}
