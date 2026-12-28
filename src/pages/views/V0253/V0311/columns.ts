import type {AppColumnDef, AppColumnLeafDef} from '@/components/grid-table';
import {isBlank, roundTo, toNumberOrZero} from '@/utils';

/**
 * 订单计划节点列定义（页面与界面桥共用一份）。
 *
 * 顺序与旧客户端 `Views/V0253/V0311.Designer.cs` 的 `VisibleIndex` 逐列一致
 * （0 日期锁定 … 46 更新时间）；`Title` 对应 `Caption`，隐藏列（`Visible=false`）不建列。
 *
 * `colFLDCDate` / `colBZRKDate` / `colZZZTime` / `colRSZWeight` / `colFZZTime`
 * 是旧客户端 GridView 的 UnboundExpression 计算列 —— 字段名保持原样，
 * 值在 `@/services/planOrderNode` 里按同一公式算好写进行数据。
 */

const DATE_WIDTH = 120;

/** 旧客户端 DisplayFormat `{0:0.##}` / `{0:0.#}`：最多 N 位小数、去掉末尾多余的 0 */
function formatTrimmed(value: unknown, digits: number): string {
    if (isBlank(value)) return '';
    return String(roundTo(toNumberOrZero(value), digits));
}

export const COLUMNS: AppColumnDef[] = [
    // 0-5：左侧冻结的 6 列（旧客户端 Fixed=Left）
    {field: 'IsLockDate', title: '日期锁定', width: 90, dataType: 'boolean', filterType: 'boolean', sortable: true},
    {field: 'OrgName', title: '组织名称', width: 100, maxWidth: 100, filterType: 'enum', sortable: true},
    {field: 'KnitOrgName', title: '织造组织名称', width: 100, maxWidth: 100, filterType: 'enum', sortable: true},
    {field: 'CreateUser', title: '业务员', width: 90, filterType: 'text', sortable: true},
    {field: 'OrderCode', title: '订单号', width: 120, filterType: 'text', sortable: true},
    {field: 'OrderStatusName', title: '订单状态', width: 90, filterType: 'enum', sortable: true},
    {field: 'StyleCode', title: '款号', width: 110, filterType: 'text', sortable: true},
    {field: 'ProductCode', title: '物料编码', width: 110, sortable: true},
    {field: 'ProductName', title: '物料名称', width: 150, sortable: true},
    {field: 'Qty', title: '数量', width: 90, dataType: 'int', aggregate: 'sum', sortable: true},
    {field: 'QRDate', title: '确认下单期', width: 110, dataType: 'date', filterType: 'date', sortable: true},
    {field: 'CompleteDate', title: '实际下单期', width: 110, dataType: 'date', filterType: 'date', sortable: true},
    {field: 'StartDate', title: '开始日期', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'SrcEndDate', title: '结束日期', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'EndDate', title: '计划结束日期', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'SewMainWork', title: '缝制主工序', width: 110, filterType: 'enum', sortable: true},
    {field: 'SewGroup', title: '缝制产线分组', width: 120, filterType: 'enum', sortable: true},
    {
        field: 'KnitWt',
        title: '织造工时',
        width: 90,
        dataType: 'double',
        fieldFormat: (record) => formatTrimmed(record.KnitWt, 2),
        sortable: true,
    },
    {
        field: 'colZZZTime',
        title: '织造总工时(h)',
        width: 110,
        dataType: 'double',
        fieldFormat: (record) => formatTrimmed(record.colZZZTime, 1),
        aggregate: 'sum',
        sortable: true,
    },
    {
        field: 'DyeWg',
        title: '染色克重',
        width: 90,
        dataType: 'double',
        fieldFormat: (record) => formatTrimmed(record.DyeWg, 2),
        sortable: true,
    },
    {
        field: 'colRSZWeight',
        title: '染色总重量(KG)',
        width: 130,
        dataType: 'double',
        fieldFormat: (record) => formatTrimmed(record.colRSZWeight, 1),
        aggregate: 'sum',
        sortable: true,
    },
    {
        field: 'SewWt',
        title: '缝制工时',
        width: 90,
        dataType: 'double',
        fieldFormat: (record) => formatTrimmed(record.SewWt, 2),
        sortable: true,
    },
    {
        field: 'colFZZTime',
        title: '缝制总工时(h)',
        width: 110,
        dataType: 'double',
        fieldFormat: (record) => formatTrimmed(record.colFZZTime, 1),
        aggregate: 'sum',
        sortable: true,
    },
    {field: 'YLDate', title: '原料可下单期', width: 110, dataType: 'date', sortable: true},
    {field: 'YLZLDate', title: '原料资料提供期', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'YLDHDate', title: '原料计划到货期', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'KnitStartDate', title: '织造开始时间', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'KnitEndDate', title: '织造结束时间', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'KnitRate', title: '织造效率', width: 90, dataType: 'double', sortable: true},
    {field: 'KnitDays', title: '织造周期', width: 90, dataType: 'int', sortable: true},
    {field: 'DyeStartDate', title: '染色开始', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'DyeEndDate', title: '染色结束', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'DyeRate', title: '染色效率', width: 90, dataType: 'double', sortable: true},
    {field: 'DyeDays', title: '染色周期', width: 90, dataType: 'int', sortable: true},
    {field: 'FLDate', title: '辅料可下单期', width: 110, dataType: 'date', sortable: true},
    {field: 'colFLDCDate', title: '辅料到仓期', width: 110, dataType: 'date', sortable: true},
    {field: 'SewStartDate', title: '缝制开始', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'SewEndDate', title: '缝制结束', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'SewRate', title: '缝制效率', width: 90, dataType: 'double', sortable: true},
    {field: 'SewDays', title: '缝制周期', width: 90, dataType: 'int', sortable: true},
    {field: 'BZFLDate', title: '包装辅料提供期', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'colBZRKDate', title: '包装入库期', width: 110, dataType: 'date', sortable: true},
    {field: 'OrderDays', title: '订单周期', width: 90, dataType: 'int', sortable: true},
    {field: 'NodeDays', title: '节点周期', width: 90, dataType: 'int', sortable: true},
    {field: 'ErrChecked', title: '是否异常', width: 90, dataType: 'boolean', filterType: 'boolean', sortable: true},
    {field: 'ErrMsg', title: '异常消息', width: 200, filterType: 'enum', sortable: true},
    {field: 'UpdateTime', title: '更新时间', width: 160, dataType: 'datetime', sortable: true},
];

/**
 * 按字段取主表的一条列定义（修改日志弹窗复用同一份列配置）。
 *
 * 弹窗的列与主表的列只有个别标题 / 顺序不同（例如弹窗里 `EndDate` 叫「结束日期」），
 * 其余（类型 / 宽度 / 格式化 / 统计）必须完全一致 —— 复制一份迟早会漂移。
 */
export function pickColumn(field: string, override?: Partial<AppColumnLeafDef>): AppColumnLeafDef {
    const found = COLUMNS.find(
        (def): def is AppColumnLeafDef => 'field' in def && def.field === field,
    );
    if (!found) throw new Error(`列定义里没有字段 ${field}`);
    return override ? {...found, ...override} : found;
}
