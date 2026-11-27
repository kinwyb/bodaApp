import {ReloadOutlined} from '@ant-design/icons';
import type {DyOrderDetailCommandFactory} from '../detailTypes';

/**
 * 刷新当前单据。
 *
 * 走 context 的 `reload`：列表页传 `loadData`，详情页签传「重拉这张单」——
 * 命令只管「让页面自己拉一遍」，不关心是哪个视图。
 */
export const refreshCommand: DyOrderDetailCommandFactory = ({reload}) => ({
    key: 'refresh',
    label: '刷新',
    icon: <ReloadOutlined/>,
    dividerBefore: true,
    onClick: () => reload(),
});
