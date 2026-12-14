import {DeleteOutlined, ExclamationCircleOutlined} from '@ant-design/icons';
import {Descriptions} from 'antd';
import {configApi} from '@/api/modules/config';
import {ErrorMessage} from '@/api/request';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import type {DepartmentCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0005_V0010");


/**
 * 删除：删掉**树上当前选中的那个部门**（旧客户端 `delBtn_ItemClick`，删的是焦点节点，
 * 不是右侧表单里的草稿）。
 *
 * 确认框先把编码 / 名称 / 上级部门摆出来：部门编码是层层前缀拼出来的，光看名称很容易
 * 把「一车间」和「二车间」下的同名班组弄混，而删除不可撤销。
 *
 * 真人点击走 `onClick`（确认框）；分身模式审批通过后由页面桥直接调 `execute`，
 * 不再重复弹框。真实终态仍由 `action.outcome` 事件上报。
 */
export const deleteCommand: DepartmentCommandFactory = ({
                                                            modal,
                                                            message,
                                                            activeNode,
                                                            isRootSelected,
                                                            canDelete,
                                                            reload,
                                                        }) => {
    const targetOf = () => {
        const departmentID = toStringOrEmpty(activeNode?.ID).trim();
        if (!activeNode || isRootSelected || !departmentID) return null;
        return {
            departmentID,
            no: toStringOrEmpty(activeNode.No),
            name: toStringOrEmpty(activeNode.Name),
            parentName: toStringOrEmpty(activeNode.ParentName),
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("请先在部门树上选中一个要删除的部门"));
        try {
            await configApi.deleteDepartment(target.departmentID);
            void message.success(`已删除部门 ${target.no} ${target.name}`.trim());
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'confirmed',
                targetIds: [target.departmentID],
                message: t("已删除"),
            });
            await reload();
        } catch (error) {
            const reason = ErrorMessage(error, '部门删除失败');
            void message.error(reason);
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'failed',
                targetIds: [target.departmentID],
                message: reason,
            });
            throw new Error(reason);
        }
    };

    return {
        key: 'delete',
        label: t("删除"),
        icon: <DeleteOutlined/>,
        permission: '删除',
        danger: true,
        waitConfirm: true,
        disabled: !canDelete,
        dividerBefore: true,
        menuCode: '81A5AF41-7BA5-45CB-937D-4A0C5549CD52',
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t("请先在部门树上选中一个要删除的部门"));
                return;
            }
            modal.confirm({
                icon: <ExclamationCircleOutlined/>,
                title: t("确认删除这个部门？"),
                width: 420,
                content: (
                    <Descriptions
                        size="small"
                        column={1}
                        colon={false}
                        styles={{
                            label: {width: 76, color: 'rgba(0, 0, 0, 0.65)'},
                            content: {color: 'rgba(0, 0, 0, 0.88)', fontWeight: 500},
                        }}
                        items={[
                            {key: 'no', label: t("部门编码"), children: target.no || '—'},
                            {key: 'name', label: t("部门名称"), children: target.name || '—'},
                            {key: 'parent', label: t("上级部门"), children: target.parentName || '—'},
                        ]}
                    />
                ),
                okText: t("确认删除"),
                cancelText: t("取消"),
                okButtonProps: {danger: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'delete',
                        outcome: 'cancelled',
                        targetIds: [target.departmentID],
                    });
                },
                onOk: async () => {
                    // 真人路径保持原行为：失败关框，原因交给 message
                    await execute().catch(() => {
                    });
                },
            });
        },
        execute,
        describeApproval: () => {
            const target = targetOf();
            if (!target) return null;
            const label = [target.no, target.name].filter(Boolean).join(' ') || target.departmentID;
            return {
                title: t("确认删除这个部门？"),
                summary: `删除部门 ${label}，删除后不可恢复。`,
                danger: true,
                target: {
                    部门编码: target.no || '—',
                    部门名称: target.name || '—',
                    上级部门: target.parentName || '—',
                },
            };
        },
    };
};
