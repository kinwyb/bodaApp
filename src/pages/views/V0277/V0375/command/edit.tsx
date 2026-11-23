import {EditOutlined} from '@ant-design/icons';
import {PROCESS_PACK_BOM_SAVE_MENU_CODE, type ProcessPackBomCommandFactory} from './types';
import {createPageTranslator} from '@/i18n';

const t = createPageTranslator('V0277_V0375');

/**
 * 编辑：打开当前物料的 BOM 矩阵编辑弹窗（C# editBtn → BomMatrixForm）。
 * 矩阵没加载出来时禁用；权限由 menuCode 控制（无权时按钮根本不渲染）。
 */
export const editCommand: ProcessPackBomCommandFactory = ({hasMatrix, openEdit}) => ({
    key: 'edit',
    label: t('编辑'),
    icon: <EditOutlined/>,
    disabled: !hasMatrix,
    menuCode: PROCESS_PACK_BOM_SAVE_MENU_CODE,
    onClick: () => {
        if (!hasMatrix) return;
        openEdit();
    },
});
