import {UnlockOutlined} from '@ant-design/icons';
import {ErrorMessage} from '@/api/request';
import {planOrderNodeApi} from '@/api/modules/plan/planOrderNode';
import {createPageTranslator} from '@/i18n';
import {toFlag} from '@/utils';
import {V0311_LOCK_POWER_ID} from './power';
import type {PlanOrderNodeCommandFactory} from './types';

const t = createPageTranslator('V0253_V0311');

/** 解锁日期：成功后把该行标成未锁定（旧客户端 `unlockDateBtn_ItemClick`） */
export const unlockDateCommand: PlanOrderNodeCommandFactory = ({activeRow, applyRowPatch, message}) => {
    const execute = async (): Promise<string> => {
        const row = activeRow;
        if (!row) throw new Error(t('没有选中行：先选中要解锁的节点'));
        if (!toFlag(row.IsLockDate)) throw new Error(t('当前行还没有锁定日期'));
        await planOrderNodeApi.unlockDate(row.PlanOrderNodeID);
        applyRowPatch(row.PlanOrderNodeID, {DaysLock: 0, IsLockDate: false});
        return `已解锁订单 ${row.OrderCode} 的日期`;
    };

    return {
        key: 'unlockDate',
        label: t('解锁日期'),
        icon: <UnlockOutlined/>,
        disabled: !activeRow || !toFlag(activeRow.IsLockDate),
        menuCode: V0311_LOCK_POWER_ID,
        onClick: () => {
            void execute().catch((error: unknown) => {
                void message.error(ErrorMessage(error, t('解锁失败')));
            });
        },
        execute,
    };
};
