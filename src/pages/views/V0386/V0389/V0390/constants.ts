/** 织造工艺详情里那几组写死的候选项（旧站 85ca 模块 data 段原样照搬） */

export const MACHINE_TYPES = ['TOP2S', 'TOP1', 'TO2PV', 'TR1', 'EX8'];
export const MACHINE_SIZES = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
export const ND_LIST = ['12', '13', '15', '16', '16.5', '17'];
export const SP_PROCESS_LIST = ['平车', '拷边'];

/** 原料配比方案：value 是 ID，label 是方案名 */
export const RATIO_OPTIONS = [
    {value: '1', label: '底纱+面纱'},
    {value: '2', label: '底纱+面纱+色纱'},
    {value: '3', label: '底纱+面纱+2种色纱'},
    {value: '4', label: '底纱+面纱+3种色纱'},
    {value: '5', label: '底纱+面纱+4种色纱'},
    {value: '6', label: '特殊面料(精品)'},
    {value: '7', label: '裸氨面料'},
];

/** 筒径联动针数：旧站 choseMachineSize() 的公式 */
export function machinePinOf(size: number | string): number {
    const n = Number(size);
    if (!Number.isFinite(n)) return 0;
    return n > 20 ? 1824 + 80 * (n - 20) : 96 * (n - 1);
}
