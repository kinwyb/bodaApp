import {PrinterOutlined} from '@ant-design/icons';
import type {DyOrderDetailCommandFactory} from '../detailTypes';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 打印当前单据。
 *
 * 打印是详情页签独有的能力（列表页没有），所以这个命令只出现在详情的命令集里。
 * 范围由详情页的 `@media print` 控制，这里只负责触发。
 */
export const printCommand: DyOrderDetailCommandFactory = ({print, activeRow}) => ({
    key: 'print',
    label: t("打印"),
    icon: <PrinterOutlined/>,
    // 详情没加载完就没有可打印的内容
    disabled: !activeRow,
    onClick: () => print(),
});
