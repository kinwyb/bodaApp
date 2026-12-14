import {CloseOutlined, EditOutlined, LoadingOutlined} from '@ant-design/icons';
import type {ProductionMonitorCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0120_V0123");


/**
 * 编辑态开关：菜单里 V0120_V0123 只配了「审核」action，
 * 这里不声明 permission，否则 CommandBar 会把这个按钮直接藏掉。
 */
export const editCommand: ProductionMonitorCommandFactory = ({editing, saving, toggleEditing}) => ({
    key: 'edit',
    label: editing ? (saving ? t("保存中…") : t("取消编辑")) : t("编辑"),
    icon: saving ? <LoadingOutlined/> : editing ? <CloseOutlined/> : <EditOutlined/>,
    disabled: saving,
    menuCode: '5D7B67AA-1631-4F8C-A1B0-A606A5F2B1D7',
    onClick: () => {
        void toggleEditing();
    },
});
