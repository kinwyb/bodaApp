import {type CapacityBridgeContext, createCapacityBridge,} from '../shared/capacityBridge';

export const SEWING_GUIDE = {
    summary: '缝制产能负荷：按周查看各缝制分类的正式 / 预排 / 全部工时、比率和差异，并显示实际产能',
    steps: ['用 capacity.page 按显示行号取周数据', '开头产能显示在缝制分类列头，中途变化才插「实际产能」行', '双击 Y/Z/A 列查看周明细'],
    terms: {
        实际产能: '产能调整里的 Item * ItemCount 人[Rate 组]；开头生效的那份显示在列头',
        比率: '累计负荷 / 标准产能',
    },
    cautions: ['缝制标准工时不乘效率', '实际产能行只在产能中途变化时出现，不参与双击明细'],
};

export function createSewingCapacityBridge(read: () => CapacityBridgeContext) {
    const bridge = createCapacityBridge(read);
    return {
        snapshot: () => bridge.snapshot(),
        handlers: bridge.handlers,
    };
}
