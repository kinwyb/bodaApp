import {ReloadOutlined} from '@ant-design/icons';
import type {DyOrderDetailCommandFactory} from '../detailTypes';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 刷新当前单据。
 *
 * 走 context 的 `reload`：列表页传 `loadData`，详情页签传「重拉这张单」——
 * 命令只管「让页面自己拉一遍」，不关心是哪个视图。
 */
export const refreshCommand: DyOrderDetailCommandFactory = ({reload}) => ({
    key: 'refresh',
    label: t("刷新"),
    icon: <ReloadOutlined/>,
    dividerBefore: true,
    onClick: () => reload(),
});
