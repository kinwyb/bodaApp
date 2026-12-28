import {LockOutlined} from '@ant-design/icons';
import {ErrorMessage} from '@/api/request';
import {planOrderNodeApi} from '@/api/modules/plan/planOrderNode';
import {createPageTranslator} from '@/i18n';
import {toFlag} from '@/utils';
import {V0311_LOCK_POWER_ID} from './power';
import type {PlanOrderNodeCommandFactory} from './types';

const t = createPageTranslator('V0253_V0311');

/** 锁定日期：成功后把该行标成已锁定（旧客户端 `lockDateBtn_ItemClick`） */
export const lockDateCommand: PlanOrderNodeCommandFactory = ({activeRow, applyRowPatch, message}) => {
    const execute = async (): Promise<string> => {
        const row = activeRow;
        if (!row) throw new Error(t('没有选中行：先选中要锁定的节点'));
        if (toFlag(row.IsLockDate)) throw new Error(t('当前行已经锁定日期'));
        await planOrderNodeApi.lockDate(row);
        applyRowPatch(row.PlanOrderNodeID, {DaysLock: 1, IsLockDate: true});
        return `已锁定订单 ${row.OrderCode} 的日期`;
    };

    return {
        key: 'lockDate',
        label: t('锁定日期'),
        icon: <LockOutlined/>,
        // 旧客户端 FocusedRowChanged：未锁定时可锁、已锁定时只能解锁；没有选中行时两边都不能点
        disabled: !activeRow || toFlag(activeRow.IsLockDate),
        menuCode: V0311_LOCK_POWER_ID,
        dividerBefore: true,
        onClick: () => {
            void execute().catch((error: unknown) => {
                void message.error(ErrorMessage(error, t('锁定失败')));
            });
        },
        execute,
    };
};
