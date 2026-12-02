import type {UIActionApprovalDraft} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import type {AutoPlanRow} from '../types';

/** 自动排产「删除计划」的审批摘要；目标取自当前计划或调用参数里的 rowId。 */
export function scheduleDeleteApproval(
    rowID: string,
    target: AutoPlanRow | null | undefined,
): UIActionApprovalDraft | null {
    if (!rowID || !target) return null;
    return {
        title: '确认删除该计划?',
        summary: `删除计划 ${toStringOrEmpty(target.Description) || rowID}，删除后不可恢复。`,
        danger: true,
        target: {
            计划ID: rowID,
            计划说明: toStringOrEmpty(target.Description) || '—',
        },
    };
}
