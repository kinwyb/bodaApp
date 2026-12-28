import {HistoryOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {PlanOrderNodeCommandFactory} from './types';

const t = createPageTranslator('V0253_V0311');

/** 修改日志：打开当前节点的修改日志弹窗（旧客户端 `changeLogBtn_ItemClick`） */
export const changeLogCommand: PlanOrderNodeCommandFactory = ({activeRow, openChangeLog}) => ({
    key: 'changeLog',
    label: t('修改日志'),
    icon: <HistoryOutlined/>,
    disabled: !activeRow,
    dividerBefore: true,
    onClick: () => {
        if (!activeRow) return;
        openChangeLog(activeRow);
    },
});
