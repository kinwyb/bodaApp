import type {AppColumnDef} from '@/components/grid-table';
import type {Translate} from '@/i18n';

/**
 * 部件档案列定义（页面与界面桥共用同一份）。
 *
 * 逐列对应旧站 `#/bangjiePLM/componentWarehouse` 的 el-table：
 * 序号 → 编码 → 部件名称 → 白坯物料分类 → 毛坯物料分类 → 创建人 → 创建时间 → 修改人 → 修改时间。
 *
 * 与部位档案（V0422）只差中间那两列分类：部件参与白坯 / 毛坯的物料归属，部位不参与。
 * 两列取的是 `*ClassName`（名称），不是 `*MaterialClass`（分类编码）—— 旧站列表也显示名称。
 *
 * 旧站把「操作」（编辑 / 删除）做成一列表格内的按钮；这里按本项目约定挪到命令条
 * （选中行后「编辑 / 删除」），列本身只保留业务字段 —— 表格是 VTable，不渲染行内按钮。
 *
 * `filterType`：旧站没有列筛选，但页面用的是 FilterTable，给编码 / 名称两个最常查的列
 * 配上筛选（筛选面板里才会出现字段），其余列不配，免得面板里塞一堆没人用的条件。
 */
export function buildPartColumns(t: Translate): AppColumnDef[] {
    return [
        {field: 'SortNo', title: t('序号'), width: 80, dataType: 'int', sortable: true},
        {field: 'Code', title: t('编码'), width: 150, sortable: true, filterType: 'text'},
        {field: 'Name', title: t('部件名称'), width: 160, sortable: true, filterType: 'text'},
        {field: 'BPMaterialClassName', title: t('白坯物料分类'), width: 140, sortable: true, filterType: 'enum'},
        {field: 'MPMaterialClassName', title: t('毛坯物料分类'), width: 140, sortable: true, filterType: 'enum'},
        {field: 'CreateUser', title: t('创建人'), width: 100, sortable: true, filterType: 'enum'},
        {field: 'CreateTime', title: t('创建时间'), width: 150, dataType: 'datetime', sortable: true},
        {field: 'UpdateUser', title: t('修改人'), width: 100, sortable: true, filterType: 'enum'},
        {field: 'UpdateTime', title: t('修改时间'), width: 150, dataType: 'datetime', sortable: true},
    ];
}
