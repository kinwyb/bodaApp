/**
 * 布尔开关归一。
 *
 * 后端 / 模型 / 表格勾选框给的「是」可能是布尔、数字或字符串，
 * 统一收成布尔值再参与业务判断。
 */
export function toFlag(value: unknown): boolean {
    return value === true || value === 'true' || value === 1 || value === '1';
}
