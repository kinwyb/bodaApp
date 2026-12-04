import type {AppColumnDef} from '@/components/grid-table';
import type {Translate} from '@/i18n';

/**
 * 缝制工序列表列。
 *
 * 顺序与旧站 634e 模块的 el-table 逐列一致。工时 / 工价两列在「编辑」命令下
 * 只对选中的那一行放开（见 index.tsx 的 canEditCell）；单据编码的复制做成命令，
 * 表格是 canvas 渲染，单元格里放不了复制按钮。
 */
export function buildSewProcessWorkColumns(t: Translate): AppColumnDef[] {
    return [
        {field: 'CreateTime', title: t('创建时间'), width: 140, dataType: 'datetime'},
        {field: 'CreateUser', title: t('创建人'), width: 70},
        {field: 'OrderCode', title: t('订单号'), width: 100},
        {field: 'StyleCode', title: t('款号'), width: 120, sortable: true},
        {
            field: 'WorkComplete',
            title: t('是否工序完成'),
            width: 110,
            dataType: 'boolean',
            sortable: true,
            style: {textAlign: 'center'},
        },
        {
            field: 'CostComplete',
            title: t('是否完成工价'),
            width: 110,
            dataType: 'boolean',
            sortable: true,
            style: {textAlign: 'center'},
        },
        {field: 'TotalGs', title: t('工时'), width: 100, dataType: 'double', style: {textAlign: 'right'}},
        {field: 'TotalGj', title: t('工价'), width: 100, dataType: 'double', style: {textAlign: 'right'}},
        {field: 'ProductName', title: t('款名称'), width: 200},
        {field: 'SewProcessWorkName', title: t('工艺名称'), width: 200},
        {field: 'UpdateUser', title: t('更新人'), width: 70},
        {field: 'UpdateTime', title: t('更新时间'), width: 140, dataType: 'datetime'},
        {field: 'SewProcessWorkID', title: t('单据编码'), width: 170, fillRemaining: true},
    ];
}
