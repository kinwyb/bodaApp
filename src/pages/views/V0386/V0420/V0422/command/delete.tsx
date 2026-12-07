import {DeleteOutlined} from '@ant-design/icons';
import {partApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {createPageTranslator} from '@/i18n';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import type {PartCommandFactory} from './types';

const t = createPageTranslator('V0386_V0420_V0422');

type DeleteTarget = {
    code: string;
    name: string;
};

const deletePowerID = '9BC106EE-EF9A-4FA4-B54E-9BCD1ACB1398'; //删除权限ID

/**
 * 删除部位：选中行逐条删（旧站是行内删除按钮，一次一条；这里允许多选，按勾选逐条提交）。
 *
 * 逐条（而不是一把 ID 数组）是因为接口只收单个 `code`：中途失败时前面的已经删掉了，
 * 这里不做回滚，报错里说清哪一条失败，用户重查后能接着删。
 */
export const deleteCommand: PartCommandFactory = ({getSelectedRows, message, modal, reload}) => {
    const targetsOf = (): DeleteTarget[] => getSelectedRows()
        .map((row) => ({
            code: toStringOrEmpty(row.Code).trim(),
            name: toStringOrEmpty(row.Name).trim(),
        }))
        .filter((target) => Boolean(target.code));

    /** 真正的删除：真人确认与分身审批共用，失败向上抛 */
    const execute = async (): Promise<void> => {
        const targets = targetsOf();
        if (targets.length === 0) throw new Error(t('没有选中部位：先选中要删除的行'));
        for (const [index, target] of targets.entries()) {
            try {
                await partApi.del(target.code);
            } catch (error) {
                throw new Error(t(
                    '删除第 {index}/{count} 条失败（编码：{code}，名称：{name}）：{reason}',
                    {
                        vars: {
                            index: String(index + 1),
                            count: String(targets.length),
                            code: target.code,
                            name: target.name || '—',
                            reason: ErrorMessage(error, t('删除失败')),
                        },
                    },
                ));
            }
        }
        await reload();
    };

    return {
        key: 'delete',
        label: t('删除'),
        icon: <DeleteOutlined/>,
        menuCode: deletePowerID,
        danger: true,
        disabled: getSelectedRows().length === 0,
        dividerBefore: true,
        waitConfirm: true,
        onClick: () => {
            const targets = targetsOf();
            if (targets.length === 0) {
                void message.warning(t('请先选择要删除的部位'));
                return;
            }
            const preview = targets
                .slice(0, 5)
                .map((target) => `${target.code} / ${target.name || '—'}`)
                .join('、');
            modal.confirm({
                title: t('删除部位'),
                content: targets.length > 1
                    ? t('确定删除选中的 {count} 条部位吗？', {vars: {count: String(targets.length)}})
                    : t('确定删除部位「{name}」吗？', {vars: {name: preview}}),
                okText: t('删除'),
                okButtonProps: {danger: true},
                cancelText: t('取消'),
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'delete',
                        outcome: 'cancelled',
                        targetIds: targets.map((target) => target.code),
                    });
                },
                onOk: async () => {
                    try {
                        await execute();
                        emitActiveUIEvent('action.outcome', {
                            actionId: 'delete',
                            outcome: 'confirmed',
                            targetIds: targets.map((target) => target.code),
                            message: t('删除成功'),
                        });
                        void message.success(t('删除成功'));
                    } catch (error) {
                        const reason = ErrorMessage(error, t('删除失败'));
                        emitActiveUIEvent('action.outcome', {
                            actionId: 'delete',
                            outcome: 'failed',
                            targetIds: targets.map((target) => target.code),
                            message: reason,
                        });
                        void message.error(reason);
                        // 返回 rejected promise 让确认框保持打开，用户能看清失败原因
                        return Promise.reject(error);
                    }
                },
            });
        },
        execute,
        describeApproval: () => {
            const targets = targetsOf();
            if (targets.length === 0) return null;
            const preview = targets
                .slice(0, 5)
                .map((target) => `${target.code} / ${target.name || '—'}`)
                .join('、');
            // target 必须覆盖全部选中项：审批期间换掉第 6 条以后的选中行时，令牌也要作废。
            const codeKey = targets.map((target) => target.code).sort().join('、');
            return {
                title: t('删除部位'),
                summary: targets.length > 1
                    ? t('删除 {count} 条部位（{preview}），删除后不可恢复。', {
                        vars: {count: String(targets.length), preview},
                    })
                    : t('删除部位「{name}」，删除后不可恢复。', {
                        vars: {name: preview},
                    }),
                danger: true,
                target: {
                    行数: targets.length,
                    部位编码: codeKey,
                },
            };
        },
    };
};
