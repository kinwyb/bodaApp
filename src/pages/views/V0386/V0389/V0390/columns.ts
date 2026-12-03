import type {AppColumnDef} from '@/components/grid-table';
import type {Translate} from '@/i18n';

/**
 * 织造工艺列表列。
 *
 * 顺序与旧站 el-table 逐列一致（序号之后：款号 → 款名称 → 题字色 → … → 更新时间）。
 * 列宽沿用旧值，宽了会把后面的列挤出屏幕。
 * 「状态」用 tag：旧站是绿字「在用」/ 红字「停用」，这里换成 antd 的色标。
 */
export function buildKnitProcessColumns(t: Translate): AppColumnDef[] {
    return [
        {field: 'StyleCode', title: t('款号'), width: 100, sortable: true},
        {field: 'ProductName', title: t('款名称'), width: 180},
        {field: 'KnitColor', title: t('题字色'), width: 100},
        {field: 'KnitProcessName', title: t('工艺名称'), width: 160},
        {field: 'ProgramName', title: t('程序名'), width: 100},
        {field: 'MachineType', title: t('机型'), width: 70},
        {field: 'MachineSize', title: t('筒径'), width: 50},
        {field: 'MachinePin', title: t('针数'), width: 60},
        {field: 'PartName', title: t('部件'), width: 80, sortable: true},
        {field: 'PartSize', title: t('尺码'), width: 70, sortable: true},
        {
            field: 'Enable',
            title: t('状态'),
            width: 70,
            style: {textAlign: 'center'},
            dataType: 'tag',
            tagUnmapped: 'hide',
            // 接口返回的 Enable 是 boolean，tag 列按原始值匹配；'true'/'false'
            // 是 VTable tagMap 的键（内部按字符串取值），不要再转成 1/0。
            tagMap: {
                true: {label: t('在用'), color: 'green'},
                false: {label: t('停用'), color: 'red'},
            },
        },
        {field: 'CreateTime', title: t('创建时间'), width: 140, dataType: 'datetime'},
        {field: 'CreateUser', title: t('创建人'), width: 70},
        {field: 'UpdateUser', title: t('更新人'), width: 70},
        {field: 'UpdateTime', title: t('更新时间'), width: 140, dataType: 'datetime'},
    ];
}
