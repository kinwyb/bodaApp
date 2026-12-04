import {CloudUploadOutlined} from '@ant-design/icons';
import {dyOrderApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


const pushPowerID = 'F68032CE-62E1-4CAF-A600-EBCD013F1605' //发布权限

/** 发布：Status 0 → 1。已发布的再点是空操作，直接提示，不打接口 */
export const publishCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => ({
    key: 'publish',
    label: t("发布"),
    icon: <CloudUploadOutlined/>,
    danger: true,
    disabled: !activeRow,
    dividerBefore: true,
    menuCode: pushPowerID,
    onClick: async () => {
        if (!activeRow) {
            void message.warning(t("没选中数据"));
            return;
        }
        if (Number(activeRow.Status) !== 0) {
            void message.warning(t("打样单已发布"));
            return;
        }
        try {
            await dyOrderApi.submit(activeRow.DyOrderID);
            void message.success(t("发布成功"));
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, t('发布失败')));
        }
    },
});
