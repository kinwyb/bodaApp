import type {KnitProcess} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import type {UIColumn, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import type {DetailRow} from './EditableDetailTable';

/**
 * 织造工艺「详情页签」的界面桥。
 *
 * 详情是独立页签（View = `V0386_V0389_V0390_<工艺ID>`），不是列表里的 if 分支；
 * 这个文件不叫 `bridged.ts`，因为那个名字是目录级接桥标记，一个目录只能有一个。
 */
export type KnitProcessDetailBridgeContext = {
    view: string;
    title: string;
    detail: KnitProcess | null;
    /** 明细行从表单组件实时取（它在内部 state 里维护末尾空白行与 __key） */
    sizeSpecs: () => DetailRow[];
    materials: () => DetailRow[];
    error: string;
    commands: CommandItem[];
};

const GUIDE: UIGuide = {
    summary: '一张织造工艺单的详情：基本信息、尺寸规格、BOM 与织造参数，可在此保存或复制到别的款号',
    steps: [
        'order 表是当前工艺（只有一行），sizeSpecs 与 materials 是两张明细表',
        '详情默认只读，先点命令条的「编辑」才允许改字段与明细；再点一次（此时是「保存」）才入库',
        '编辑态的明细表右键可复制 / 插入 / 上移 / 下移，移动后序号列按当前行序自动重排',
        '「复制工艺」先按款号查候选工艺，选一条后把它的参数覆盖到当前工艺（款号 / 款名 / 部件 / 尺码 / 工艺名保留）',
    ],
    cautions: [
        '尺寸规格与 BOM 的末尾空白行不算数据，保存时会自动去掉',
        '启停 / 删除 / 同步工艺在列表页做，详情页只有编辑 / 保存 / 复制工艺 / 返回列表',
    ],
};

const ORDER_COLUMNS: UIColumn[] = [
    {field: 'KnitProcessID', title: '工艺ID'},
    {field: 'StyleCode', title: '款号'},
    {field: 'ProductName', title: '款式名称'},
    {field: 'PartName', title: '部件'},
    {field: 'PartSize', title: '尺码'},
    {field: 'KnitProcessName', title: '工艺名称'},
    {field: 'ProgramName', title: '程序名'},
    {field: 'MachineType', title: '机型'},
    {field: 'MachineSize', title: '筒径'},
    {field: 'MachinePin', title: '针数'},
    {field: 'YLRatio', title: '原料配比'},
    {field: 'OutMachineWeight', title: '下机克重'},
    {field: 'WeightAllowance', title: '克重公差值'},
    {field: 'Colors', title: '几种颜色'},
    {field: 'CustomerProductCode', title: '客款号'},
    {field: 'RouteMemo', title: '穿线要求'},
    {field: 'WorkMemo', title: '注意事项'},
    {field: 'DebugProgramName', title: '调机程序'},
    {field: 'DebugProgramWeight', title: '调机克重'},
    {field: 'OffMachineTimeVal', title: '下机时间'},
    {field: 'MachineRunSpeed', title: '机器转速'},
    {field: 'BoreSize', title: '生克罩内径'},
    {field: 'SquareWeight', title: '平方克重'},
    {field: 'SPProcess', title: '毛坯工艺'},
    {field: 'ProductColor', title: '大货颜色'},
    {field: 'Temperature', title: '温度'},
    {field: 'Humidity', title: '湿度'},
    {field: 'ProductLoss', title: '产品损耗'},
    {field: 'ND', title: '织造难度系数'},
    {field: 'Memo', title: '备注'},
];

const SIZE_COLUMNS: UIColumn[] = [
    {field: 'SpecID', title: '部位编码'},
    {field: 'SpecName', title: '部位名称'},
    {field: 'HotDownSize', title: '热下机'},
    {field: 'DyeBackSize', title: '回染尺寸'},
    {field: 'CompSize', title: '定型尺寸'},
    {field: 'Memo', title: '备注'},
    {field: 'EndProduct', title: '成品尺寸'},
    {field: 'Allowance', title: '公差'},
];

const MATERIAL_COLUMNS: UIColumn[] = [
    {field: 'MaterialCode', title: '原料编码'},
    {field: 'MaterialName', title: '原材料'},
    {field: 'VFree4Name', title: '批号/规格'},
    {field: 'VFree6Name', title: '颜色'},
    {field: 'VFree7Name', title: '捻向'},
    {field: 'VFree8Name', title: '特性'},
    {field: 'Productor', title: '生产厂商'},
    {field: 'Tension', title: '张力'},
    {field: 'ComponentVal', title: '成分比(%)'},
];

function table(name: string, rowKey: string, columns: UIColumn[], rows: Array<Record<string, unknown>>) {
    return {
        name,
        rowKey,
        total: rows.length,
        loaded: rows.length,
        columns,
        sorts: [],
        grouped: false,
        rows,
        window: {offset: 0, limit: rows.length},
    };
}

/** 数据没到时的占位表：让模型知道「读不到」而不是「这张单没有明细」 */
function unreadableTable(name: string, rowKey: string, columns: UIColumn[], reason: string) {
    return {
        name,
        rowKey,
        readable: false,
        readableReason: reason,
        total: 0,
        loaded: 0,
        columns,
        sorts: [],
        grouped: false,
        rows: [],
        window: {offset: 0, limit: 0},
    };
}

/** 命令展平：下拉子项也要变成可执行的 action */
function flatten(items: CommandItem[]): CommandItem[] {
    return items.flatMap((item) => [item, ...flatten(item.children ?? [])]);
}

export function createKnitProcessDetailBridge(getContext: () => KnitProcessDetailBridgeContext): UIBridgeHost {
    // 必须每次读最新 context：commands / 明细行会随用户操作变化，桥本身只创建一次
    const read = getContext;

    const snapshot = (): UISnapshotData => {
        const current = read();
        const detail = current.detail;
        const reason = current.error || '详情数据尚未加载';
        return {
            view: current.view,
            title: current.title,
            mode: 'detail',
            guide: GUIDE,
            actions: flatten(current.commands).map((item) => ({
                id: item.key,
                label: item.label,
                disabled: item.disabled ?? false,
            })),
            query: [],
            tables: [
                detail
                    ? table('order', 'KnitProcessID', ORDER_COLUMNS, [detail as unknown as Record<string, unknown>])
                    : unreadableTable('order', 'KnitProcessID', ORDER_COLUMNS, reason),
                detail
                    ? table('sizeSpecs', '__key', SIZE_COLUMNS, current.sizeSpecs() as Array<Record<string, unknown>>)
                    : unreadableTable('sizeSpecs', '__key', SIZE_COLUMNS, reason),
                detail
                    ? table('materials', '__key', MATERIAL_COLUMNS, current.materials() as Array<Record<string, unknown>>)
                    : unreadableTable('materials', '__key', MATERIAL_COLUMNS, reason),
            ],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {};
    flatten(read().commands).forEach((item) => {
        handlers[item.key] = () => {
            const latest = flatten(read().commands).find((command) => command.key === item.key);
            if (!latest?.onClick) throw new Error(`「${item.label}」当前不可执行`);
            latest.onClick();
            return `已执行：${latest.label}`;
        };
    });

    return {snapshot, handlers, ready: () => read().detail !== null};
}
