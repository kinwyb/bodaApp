import type {AppColumnDef} from '@/components/grid-table';
import type {Translate} from '@/i18n';

/**
 * 部位档案列定义（页面与界面桥共用同一份）。
 *
 * 逐列对应旧站 `#/bangjiePLM/partWarehouse` 的 el-table：
 * 序号 → 编码 → 部位名称 → 创建人 → 创建时间 → 修改人 → 修改时间。
 *
 * 旧站把「操作」（编辑 / 删除）做成一列表格内的按钮；这里按本项目约定挪到命令条
 * （选中行后「修改 / 删除」），列本身只保留业务字段 —— 表格是 VTable，不渲染行内按钮。
 *
 * `filterType`：旧站没有列筛选，但页面用的是 FilterTable，给编码 / 名称两个最常查的列
 * 配上筛选（筛选面板里才会出现字段），其余列不配，免得面板里塞一堆没人用的条件。
 */
export function buildPartColumns(t: Translate): AppColumnDef[] {
    return [
        {field: 'SortNo', title: t('序号'), width: 80, dataType: 'int', sortable: true},
        {field: 'Code', title: t('编码'), width: 150, sortable: true, filterType: 'text'},
        {field: 'Name', title: t('部位名称'), width: 160, sortable: true, filterType: 'text'},
        {field: 'CreateUser', title: t('创建人'), width: 100, sortable: true, filterType: 'enum'},
        {field: 'CreateTime', title: t('创建时间'), width: 150, dataType: 'datetime', sortable: true},
        {field: 'UpdateUser', title: t('修改人'), width: 100, sortable: true, filterType: 'enum'},
        {field: 'UpdateTime', title: t('修改时间'), width: 150, dataType: 'datetime', sortable: true},
    ];
}
