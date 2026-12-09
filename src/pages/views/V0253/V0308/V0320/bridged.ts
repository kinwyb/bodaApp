import {type CapacityBridgeContext, createCapacityBridge,} from '../shared/capacityBridge';

export const WEAVING_OUT_GUIDE = {
    summary: '织造(委外)产能：只看外发订单在各机型、各周的正式 / 预排 / 全部负荷和异常',
    steps: ['用 capacity.page 按显示行号取周数据', '双击 Y/Z/A 列查看只读周明细'],
    cautions: ['本页只统计外发订单', '周明细只读，不能完成或删除项目'],
};

export function createWeavingOutBridge(read: () => CapacityBridgeContext) {
    const bridge = createCapacityBridge(read);
    return {
        snapshot: () => bridge.snapshot(),
        handlers: bridge.handlers,
    };
}
