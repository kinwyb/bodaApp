import {DeleteOutlined, ExclamationCircleOutlined} from '@ant-design/icons';
import {Descriptions} from 'antd';
import type {PackBomMatrix} from '@/api/schemas/nc/bomMatrix.ts';
import {toStringOrEmpty} from '@/utils';
import {packBomMatrixApi} from '@/api/modules/nc/bomMatrix.ts';
import {ErrorMessage} from '@/api/request.ts';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {PACK_BOM_MATRIX_DEL_MENU_CODE, type PackBomMatrixCommandFactory} from './types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0277_V0354");


/**
 * 空值统一显示成「—」：确认框里留白会让人以为那一项没存，
 * 而「这一份确实没填包装数量」是有用的信息。
 */
function orDash(value: unknown): string {
    return toStringOrEmpty(value).trim() || '—';
}

/**
 * 摘要一行 → 确认框里的四条主信息（项目 / 物料 / 包装方法 / 包装数量）。
 *
 * 为什么不用一句话串起来：原来那行 `[ 项目 ] [ 物料 ] [ 方法 ] [ 数量 ]` 全靠中括号分隔，
 * 四段值一长就挤在一起，删的是哪一份全凭用户自己数括号。改成「标签 - 值」逐行摆开，
 * 每一项对应屏幕上的哪一列一目了然（列定义见 `../columns.ts`）。
 */
function summaryItems(row: PackBomMatrix) {
    const code = toStringOrEmpty(row.PackMaterialCode).trim();
    const name = toStringOrEmpty(row.PackMaterialName).trim();
    return [
        {key: 'project', label: t("项目"), children: orDash(row.ProjectCode)},
        // 物料给「编码 + 名称」：编码是唯一标识，名称才是人认得出来的那个
        {key: 'material', label: t("物料"), children: code && name ? `${code} ${name}` : orDash(code || name)},
        {key: 'method', label: t("包装方式"), children: orDash(row.PackMethod)},
        {key: 'num', label: t("包装方法"), children: orDash(row.PackNum)},
    ];
}

/**
 * 删除：删掉选中的那一份矩阵。
 *
 * 确认框里先把四条主信息摆出来，用户点「确认删除」之前得清楚删的是哪一份 ——
 * 删除不可撤销，所以**先看主键**：没有 `PackBomMatrixID` 就报错，别让它打完接口再静默什么都不发生。
 *
 * 真人点击走 `onClick`（确认框）；分身模式审批通过后由页面桥直接调 `execute`，不再重复弹框。
 */
export const deleteCommand: PackBomMatrixCommandFactory = ({modal, message, activeRow, hasSelection, reload}) => {
    const targetOf = () => {
        if (!activeRow) return null;
        const matrixID = toStringOrEmpty(activeRow.PackBomMatrixID).trim();
        if (!matrixID) return null;
        const code = toStringOrEmpty(activeRow.PackMaterialCode).trim();
        const name = toStringOrEmpty(activeRow.PackMaterialName).trim();
        return {
            matrixID,
            project: orDash(activeRow.ProjectCode),
            material: code && name ? `${code} ${name}` : orDash(code || name),
            method: orDash(activeRow.PackMethod),
            num: orDash(activeRow.PackNum),
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("这一行没有主键（PackBomMatrixID），无法删除"));
        try {
            await packBomMatrixApi.delete(target.matrixID);
            void message.success(t("已删除"));
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'confirmed',
                targetIds: [target.matrixID],
                message: t("已删除"),
            });
            // 列表按当前查询条件重拉：删完这一行就不该还留在屏幕上
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, '删除失败');
            void message.error(text);
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'failed',
                targetIds: [target.matrixID],
                message: text,
            });
            throw new Error(text);
        }
    };

    return {
        key: 'delete',
        label: t("删除"),
        icon: <DeleteOutlined/>,
        danger: true,
        waitConfirm: true,
        disabled: !hasSelection,
        menuCode: PACK_BOM_MATRIX_DEL_MENU_CODE,
        onClick: () => {
            const row = activeRow;
            const target = targetOf();
            if (!row || !target) {
                void message.warning(t("请先选中一行矩阵"));
                return;
            }
            modal.confirm({
                icon: <ExclamationCircleOutlined/>,
                title: t("确认删除这份包装 BOM 矩阵？"),
                width: 440,
                content: (
                    <>
                        <Descriptions
                            size="small"
                            column={1}
                            colon={false}
                            // 标签固定宽度、值可换行：物料名再长也不会把标签挤成两行
                            styles={{
                                label: {width: 76, color: 'rgba(0, 0, 0, 0.65)'},
                                content: {color: 'rgba(0, 0, 0, 0.88)', fontWeight: 500},
                            }}
                            items={summaryItems(row)}
                        />
                        {/* 靠右：不抢上面四条主信息的视线，又能紧贴「确认删除」按钮一侧 */}
                        <div style={{marginTop: 8, fontSize: 12, color: 'rgba(0, 0, 0, 0.45)', textAlign: 'right'}}>
                            {t("删除后不可恢复")}</div>
                    </>
                ),
                okText: t("确认删除"),
                cancelText: t("取消"),
                okButtonProps: {danger: true},
                mask: {blur: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'delete',
                        outcome: 'cancelled',
                        targetIds: [target.matrixID],
                    });
                },
                onOk: async () => {
                    // 真人路径保持原行为：失败关框，原因交给 message
                    await execute().catch(() => {});
                },
            });
        },
        execute,
        describeApproval: () => {
            const target = targetOf();
            if (!target) return null;
            return {
                title: t("确认删除这份包装 BOM 矩阵？"),
                summary: `删除包装 BOM 矩阵：项目 ${target.project}，物料 ${target.material}，包装方式 ${target.method}。删除后不可恢复。`,
                danger: true,
                target: {
                    项目: target.project,
                    物料: target.material,
                    包装方式: target.method,
                    包装数量: target.num,
                },
            };
        },
    };
};
