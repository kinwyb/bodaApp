import {type CapacityBridgeContext, createCapacityBridge,} from '../shared/capacityBridge';

export const WEAVING_GUIDE = {
    summary: '织造产能负荷：按周查看各机型的正式 / 预排 / 全部工时、比率和差异，异常工时单独汇总',
    steps: [
        '数据行不在快照里：用 capacity.page 传 offset / limit 取',
        '换组织 / 产地 / 订单号用 query.set',
        '双击正式 / 预排 / 全部列可打开该周的订单明细',
    ],
    terms: {
        正式: '字段后缀 Z，ProjectType=1 的负荷',
        预排: '字段后缀 Y，ProjectType=2/3 的负荷',
        全部: '字段后缀 A，正式 + 预排',
        比率: '字段后缀 R，已用负荷 / 标准产能',
        差异: '字段后缀 L，已用负荷 - 标准产能',
        实际产能: '产能调整里的 Item h * 台数 * 效率；开头生效的那份显示在机型列头上，中途变了才单独插一行',
    },
    cautions: [
        '正常机型的负荷列是累计工时，不是当周增量',
        '过去周的比率 / 差异列不显示',
        '「实际产能」行只在产能中途变化时出现，开头的产能已在机型列头上，不参与双击明细',
    ],
};

export function createWeavingCapacityBridge(read: () => CapacityBridgeContext) {
    const bridge = createCapacityBridge(read);
    return {
        snapshot: () => bridge.snapshot(),
        handlers: bridge.handlers,
    };
}
