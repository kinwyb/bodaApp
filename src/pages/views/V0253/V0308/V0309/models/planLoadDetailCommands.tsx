import {CheckOutlined, DeleteOutlined} from '@ant-design/icons';
import type {CommandItem} from '@/components/CommandBar';
import type {CommandContext} from '@/components/commands';
import {ErrorMessage} from '@/api/request';
import {batchEndPlanLoad, deletePlanLoadProject} from '@/services/planLoad';

export type PlanLoadDetailCommandDeps = {
    canEdit: boolean;
    canComplete: boolean;
    canDelete: boolean;
    removeRows: (rowKeys: string[]) => void;
};

export type PlanLoadDetailCommandContext = CommandContext<PlanLoadDetailCommandDeps>;

function selectedRows(ctx: PlanLoadDetailCommandContext): Array<Record<string, unknown>> {
    return ctx.tableRef.current?.getSelection().rows ?? [];
}

function activeRecord(ctx: PlanLoadDetailCommandContext): Record<string, unknown> | undefined {
    return ctx.tableRef.current?.getActiveRow().record;
}

export function buildPlanLoadDetailCommands(ctx: PlanLoadDetailCommandContext): CommandItem[] {
    const complete = async (): Promise<string> => {
        const rows = selectedRows(ctx);
        if (rows.length === 0) throw new Error('请先选择要完成的订单款式');
        await batchEndPlanLoad(rows);
        ctx.removeRows(rows.map((row) => String(row._rowKey ?? '')));
        return `已完成 ${rows.length} 行订单款式`;
    };

    const deleteProject = async (): Promise<string> => {
        const record = activeRecord(ctx);
        const projectCode = String(record?.ProjectCode ?? '').trim();
        if (!projectCode) throw new Error('请先选中一行有项目号的数据');
        await deletePlanLoadProject(projectCode);
        return `已删除项目号 ${projectCode}，请刷新数据`;
    };

    return [
        {
            key: 'complete',
            label: '完成',
            icon: <CheckOutlined/>,
            disabled: !ctx.canEdit || !ctx.canComplete,
            waitConfirm: true,
            onClick: () => {
                const rows = selectedRows(ctx);
                if (rows.length === 0) {
                    void ctx.message.warning('请先选择要完成的订单款式');
                    return;
                }
                ctx.modal.confirm({
                    title: '完成',
                    content: '确定完成选中订单款式?',
                    onOk: async () => {
                        try {
                            const text = await complete();
                            void ctx.message.success(text);
                        } catch (error) {
                            void ctx.message.error(ErrorMessage(error, '保存失败'));
                            throw error;
                        }
                    },
                });
            },
            execute: complete,
            describeApproval: () => {
                const rows = selectedRows(ctx);
                return {
                    title: '完成订单款式',
                    summary: `完成当前选中的 ${rows.length} 行订单款式`,
                    target: {rowKeys: rows.map((row) => row._rowKey)},
                };
            },
        },
        {
            key: 'deleteProject',
            label: '删除项目',
            icon: <DeleteOutlined/>,
            danger: true,
            disabled: !ctx.canEdit || !ctx.canDelete,
            dividerBefore: true,
            waitConfirm: true,
            onClick: () => {
                const record = activeRecord(ctx);
                const projectCode = String(record?.ProjectCode ?? '').trim();
                if (!projectCode) {
                    void ctx.message.warning('请先选中一行有项目号的数据');
                    return;
                }
                ctx.modal.confirm({
                    title: '删除项目',
                    content: '确定项目号错误，需要删除该项目号?',
                    okButtonProps: {danger: true},
                    onOk: async () => {
                        try {
                            const text = await deleteProject();
                            void ctx.message.success(text);
                        } catch (error) {
                            void ctx.message.error(ErrorMessage(error, '删除失败'));
                            throw error;
                        }
                    },
                });
            },
            execute: deleteProject,
            describeApproval: () => {
                const projectCode = String(activeRecord(ctx)?.ProjectCode ?? '').trim();
                return {
                    title: '删除项目号',
                    summary: `删除项目号 ${projectCode}`,
                    danger: true,
                    target: {projectCode},
                };
            },
        },
    ];
}
