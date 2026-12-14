import {CheckOutlined, DeleteOutlined, ExportOutlined, ReloadOutlined,} from '@ant-design/icons';
import type {CommandItem} from '@/components/CommandBar';
import type {CommandContext} from '@/components/commands';
import {ErrorMessage} from '@/api/request';
import {toNumberOrZero} from '@/utils';
import {batchEndPlanLoad, deletePlanLoadProject, setPlanLoadProjectWW,} from '@/services/planLoad';

export type PlanLoadOrderSettingCommandDeps = {
    canEdit: boolean;
    canOrderOut: boolean;
    allowDeleteProject: boolean;
    canExtraComplete: boolean;
    employeeNo: string;
    activeRow: Record<string, unknown> | null;
    removeRows: (rowKeys: string[]) => void;
    reload: () => Promise<void>;
    openExtraComplete: (projectCode: string) => void;
};

export type PlanLoadOrderSettingCommandContext = CommandContext<PlanLoadOrderSettingCommandDeps>;

function selectedRows(ctx: PlanLoadOrderSettingCommandContext): Array<Record<string, unknown>> {
    return ctx.tableRef.current?.getSelection().rows ?? [];
}

function activeRecord(ctx: PlanLoadOrderSettingCommandContext): Record<string, unknown> | undefined {
    return ctx.activeRow ?? ctx.tableRef.current?.getActiveRow().record;
}

function projectCodeOf(record: Record<string, unknown> | undefined): string {
    return String(record?.ProjectCode ?? '').trim();
}

export function buildPlanLoadOrderSettingCommands(
    settingType: 'knit' | 'sew',
    ctx: PlanLoadOrderSettingCommandContext,
): CommandItem[] {
    const complete = async (): Promise<string> => {
        const rows = selectedRows(ctx)
            .filter((row) => toNumberOrZero(row.ProjectType) === 1);
        if (rows.length === 0) throw new Error('请先选择要完成的正式订单款式');
        await batchEndPlanLoad(rows);
        ctx.removeRows(rows.map((row) => String(row._rowKey ?? '')));
        return `已完成 ${rows.length} 行订单款式`;
    };

    const orderOut = async (): Promise<string> => {
        if (!ctx.canOrderOut) throw new Error('无权操作');
        const record = activeRecord(ctx);
        const projectCode = projectCodeOf(record);
        if (!projectCode) throw new Error('请先选中一行有项目号的数据');
        if (!ctx.employeeNo) throw new Error('当前登录用户缺少员工号，不能执行整单委外');
        await setPlanLoadProjectWW(projectCode, ctx.employeeNo);
        await ctx.reload();
        return `已将项目号 ${projectCode} 设置为整单委外`;
    };

    const deleteProject = async (): Promise<string> => {
        const projectCode = projectCodeOf(activeRecord(ctx));
        if (!projectCode) throw new Error('请先选中一行有项目号的数据');
        await deletePlanLoadProject(projectCode);
        return `已删除项目号 ${projectCode}，请刷新数据`;
    };

    return [
        {
            key: 'complete',
            label: '完成',
            icon: <CheckOutlined/>,
            disabled: !ctx.canEdit,
            waitConfirm: true,
            onClick: () => {
                const records = selectedRows(ctx)
                    .filter((row) => toNumberOrZero(row.ProjectType) === 1);
                if (records.length === 0) {
                    void ctx.message.warning('请先选择要完成的正式订单款式');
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
                const records = selectedRows(ctx)
                    .filter((row) => toNumberOrZero(row.ProjectType) === 1);
                return {
                    title: '完成订单款式',
                    summary: `完成当前选中的 ${records.length} 行订单款式`,
                    target: {rowKeys: records.map((row) => row._rowKey)},
                };
            },
        },
        {
            key: 'orderOut',
            label: '整单委外',
            icon: <ExportOutlined/>,
            disabled: !ctx.canOrderOut || !ctx.activeRow,
            waitConfirm: true,
            onClick: () => {
                if (!ctx.canOrderOut) {
                    void ctx.message.warning('无权操作');
                    return;
                }
                const projectCode = projectCodeOf(activeRecord(ctx));
                if (!projectCode) {
                    void ctx.message.warning('请先选中一行有项目号的数据');
                    return;
                }
                ctx.modal.confirm({
                    title: '整单委外',
                    content: '确定要设置选中订单为整单委外吗?',
                    onOk: async () => {
                        try {
                            const text = await orderOut();
                            void ctx.message.success(text);
                        } catch (error) {
                            void ctx.message.error(ErrorMessage(error, '保存失败'));
                            throw error;
                        }
                    },
                });
            },
            execute: orderOut,
            describeApproval: () => {
                const projectCode = projectCodeOf(activeRecord(ctx));
                return {
                    title: '整单委外',
                    summary: `将项目号 ${projectCode} 设置为整单委外`,
                    danger: true,
                    target: {projectCode},
                };
            },
        },
        ...(ctx.allowDeleteProject ? [{
            key: 'deleteProject',
            label: '删除项目',
            icon: <DeleteOutlined/>,
            danger: true,
            disabled: !ctx.canEdit || !ctx.activeRow || toNumberOrZero(ctx.activeRow.ProjectType) === 1,
            waitConfirm: true,
            onClick: () => {
                const projectCode = projectCodeOf(activeRecord(ctx));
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
                const projectCode = projectCodeOf(activeRecord(ctx));
                return {
                    title: '删除项目号',
                    summary: `删除项目号 ${projectCode}`,
                    danger: true,
                    target: {projectCode},
                };
            },
        } satisfies CommandItem] : []),
        ...(ctx.canExtraComplete ? [{
            key: 'extraComplete',
            label: '产量抵扣',
            icon: <ExportOutlined/>,
            permission: '产量抵扣',
            disabled: !ctx.canEdit || !ctx.activeRow,
            dividerBefore: true,
            menuCode: settingType === 'sew' ? 'C7A9F8EB-618C-4A2B-8D91-EEB1B0F16660' : '804E6DFC-4DC2-4D30-9C36-713035719F54',
            onClick: () => {
                if (!ctx.canEdit) {
                    void ctx.message.warning('只有当前组织与查询组织一致时才允许修改');
                    return;
                }
                const projectCode = projectCodeOf(activeRecord(ctx));
                if (!projectCode) {
                    void ctx.message.warning('请先选中一行有项目号的数据');
                    return;
                }
                ctx.openExtraComplete(projectCode);
            },
            execute: () => {
                if (!ctx.canEdit) throw new Error('只有当前组织与查询组织一致时才允许修改');
                const projectCode = projectCodeOf(activeRecord(ctx));
                if (!projectCode) throw new Error('请先选中一行有项目号的数据');
                ctx.openExtraComplete(projectCode);
                return '已打开产量抵扣弹窗';
            },
        } satisfies CommandItem] : []),
        {
            key: 'refresh',
            label: '刷新数据',
            icon: <ReloadOutlined/>,
            dividerBefore: true,
            onClick: () => {
                void ctx.reload();
            },
            execute: () => ctx.reload().then(() => '已刷新数据'),
        },
    ];
}
