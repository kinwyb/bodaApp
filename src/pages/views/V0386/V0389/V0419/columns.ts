/**
 * V0386_V0389_V0419（工艺包查询）的列定义，页面与界面桥共用同一份。
 *
 * 五组列对应页面五张表：
 * - PACK_COLUMNS：左上「工艺包」（AllVersion=false，每个打样单只出一条）；
 * - HISTORY_COLUMNS：右上「工艺包历史记录」（同一打样单的全部版本，AllVersion=true）；
 * - MATERIAL_COLUMNS：下方「物料列表」标签页（详情 StyleMaterials）；
 * - KNIT_PROCESS_COLUMNS / PROCESS_COLUMNS：织造 / 染色 / 缝制工艺标签页
 *   （详情 KnitProcess / DyeProcess / SewProcess，都是 ProcessPackMatch 形状）。
 *
 * 列标题写中文即可：`buildColumns` 会按页面 scope 走 i18n。
 * 织造比染色 / 缝制多一列「色纱色」（KnitColor），其余字段完全一致，所以共用一份工艺列。
 *
 * **只有左上工艺包列表带 `filterType`**（那张表用 FilterTable，需要列头筛选）：
 * 右上历史记录与下方四个标签页都是裸 `GridTable`，配了 `filterType` 也不会出现筛选面板，
 * 反而会让界面桥多出永远用不上的 `<name>.filter*` 命令，所以一律不配。
 */

import type {AppColumnDef} from '@/components/grid-table';
import {t} from "@/i18n";

/** 左上：工艺包列表（与 V0375 的工艺包表同形，列顺序按旧客户端 VisibleIndex） */
export const PACK_COLUMNS: AppColumnDef[] = [
    {field: 'DesignStyleID', title: '打样单号', width: 117, minWidth: 100, filterType: 'text'},
    {field: 'DesignType', title: '打样类型', width: 100, minWidth: 90, filterType: 'enum'},
    {field: 'OrderCode', title: '订单号', width: 117, minWidth: 100, filterType: 'text'},
    {field: 'StyleCode', title: '款号', width: 117, minWidth: 100, filterType: 'text'},
    {field: 'ProductName', title: '款式名称', width: 151, minWidth: 120, filterType: 'text'},
    {field: 'Version', title: '版本号', width: 70, minWidth: 60, filterType: 'text'},
];

/**
 * 右上：工艺包历史记录。
 *
 * 同一打样单的全部版本，主键仍是 ProcessPackID —— 选中哪一行决定下方详情看哪个版本。
 * 这里不重复打样单号 / 款号（整张表都是同一个打样单），只留版本与时间，方便挑版本。
 *
 * **不配 `filterType`**：这张表用裸 `GridTable`（没有筛选面板与搜索框）——
 * 历史版本本来就没几条，顺序（最新在前）就是它要表达的东西，筛选只会把它藏起来。
 */
export const HISTORY_COLUMNS: AppColumnDef[] = [
    {field: 'Version', title: '版本号', width: 80, minWidth: 60},
    {field: 'CreateUser', title: '创建人', width: 100, minWidth: 80},
    {field: 'CreateTime', title: '创建时间', width: 150, minWidth: 130, dataType: 'datetime'},
    {field: 'UpdateUser', title: '更新人', width: 100, minWidth: 80},
    {field: 'UpdateTime', title: '更新时间', width: 150, minWidth: 130, dataType: 'datetime'},
];

/** 下方「物料列表」标签页：工艺包详情里的 StyleMaterials（裸 GridTable，只读展示） */
export const MATERIAL_COLUMNS: AppColumnDef[] = [
    {field: 'OrderCode', title: '订单号', width: 130, minWidth: 100},
    {field: 'StyleCode', title: '款号', width: 120, minWidth: 100},
    {field: 'Part', title: '部件名称', width: 110, minWidth: 90},
    {field: 'MaterialCode', title: '物料编码', width: 140, minWidth: 110},
    {field: 'MaterialName', title: '物料名称', width: 180, minWidth: 130},
    {field: 'MaterialSpec', title: '物料规格', width: 140, minWidth: 100},
    {field: 'MaterialTypeVal', title: '物料型号', width: 120, minWidth: 90},
    {field: 'Measdoc', title: '单位', width: 70, minWidth: 60},
    {
        field: 'Status', title: 'NC绑定', width: 70, minWidth: 60, dataType: 'tag', tagMap: {
            '已绑定': {label: t('绑定'), color: 'green'},
            '未绑定': {label: t('未绑定'), color: 'red'},
        }
    },
];

/**
 * 下方「织造工艺列表」标签页：详情 KnitProcess（ProcessPackMatch）。
 * 织造关心色纱色，所以比染色 / 缝制多一列。
 */
export const KNIT_PROCESS_COLUMNS: AppColumnDef[] = [
    {field: 'MaterialCode', title: '物料编码', width: 140, minWidth: 110},
    {field: 'MaterialName', title: '物料名称', width: 160, minWidth: 120},
    {field: 'ProcessName', title: '工艺名称', width: 130, minWidth: 100},
    {field: 'Part', title: '部件', width: 100, minWidth: 80},
    {field: 'PartSize', title: '部件尺码', width: 100, minWidth: 80},
    {field: 'KnitColor', title: '织造色', width: 100, minWidth: 80},
    {field: 'Size', title: '尺码', width: 90, minWidth: 70},
    {field: 'Dishu', title: '底数', width: 90, minWidth: 70, dataType: 'double'},
    {field: 'UseNum', title: '子项用量', width: 90, minWidth: 70, dataType: 'int'},
];

/**
 * 下方「染色工艺列表」标签页：详情 DyeProcess（ProcessPackMatch）。
 * 染色关心色纱色和成品色对应关系
 */
export const DYE_PROCESS_COLUMNS: AppColumnDef[] = [
    {field: 'MaterialCode', title: '物料编码', width: 140, minWidth: 110},
    {field: 'MaterialName', title: '物料名称', width: 160, minWidth: 120},
    {field: 'Part', title: '部件', width: 100, minWidth: 80},
    {field: 'Color', title: '颜色', width: 100, minWidth: 80},
    {field: 'KnitColor', title: '织造色', width: 100, minWidth: 80},
    {field: 'Dishu', title: '底数', width: 90, minWidth: 70, dataType: 'double'},
    {field: 'UseNum', title: '子项用量', width: 90, minWidth: 70, dataType: 'int'},
];

/**
 * 下方「缝制工艺列表」标签页：详情 SewProcess（ProcessPackMatch）。
 * 缝制关心成品色对和尺码
 */
export const SEW_PROCESS_COLUMNS: AppColumnDef[] = [
    {field: 'MaterialCode', title: '物料编码', width: 140, minWidth: 110},
    {field: 'MaterialName', title: '物料名称', width: 160, minWidth: 120},
    {field: 'Color', title: '颜色', width: 100, minWidth: 80},
    {field: 'Size', title: '尺码', width: 90, minWidth: 70},
    {field: 'ProcessName', title: '工艺名称', width: 130, minWidth: 100},
    {field: 'Dishu', title: '底数', width: 90, minWidth: 70, dataType: 'double'},
    {field: 'UseNum', title: '子项用量', width: 90, minWidth: 70, dataType: 'int'},
];
