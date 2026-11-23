import {CloudUploadOutlined} from '@ant-design/icons';
import {PROCESS_PACK_BOM_SAVE_MENU_CODE, type ProcessPackBomCommandFactory} from './types';
import {createPageTranslator} from '@/i18n';

const t = createPageTranslator('V0277_V0375');

/**
 * 发布：打开「BOM矩阵明细」弹窗（C# buildBtn → BomBuildForm），对当前矩阵的规则
 * 做发布 / 取消发布 / 更新。命令只负责打开弹窗，真正的推送在弹窗里由用户确认 ——
 * 与 V0354 共用 `MatrixPushModal`，所以这里不标 waitConfirm（确认框在弹窗内部）。
 * 矩阵没落库（BomMatrixID 为空）时禁用，与 C# buildBtn.Enabled 一致。
 */
export const publishCommand: ProcessPackBomCommandFactory = ({canPublish, openPush}) => ({
    key: 'publish',
    label: t('发布'),
    icon: <CloudUploadOutlined/>,
    dividerBefore: true,
    disabled: !canPublish,
    menuCode: PROCESS_PACK_BOM_SAVE_MENU_CODE,
    onClick: () => {
        if (!canPublish) return;
        openPush();
    },
});
