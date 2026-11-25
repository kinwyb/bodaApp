import type {UIDialogHost} from '@/pages/agent/ui-bridge';

export type PlanScoreBridgeContext = {
    score: string;
    analysis: string;
    close: () => void;
};

export function createPlanScoreBridge(read: () => PlanScoreBridgeContext): UIDialogHost {
    return {
        snapshot: () => {
            const ctx = read();
            return {
                id: 'planScore',
                title: '计划得分',
                mode: 'view',
                recordId: null,
                fields: [
                    {id: 'score', label: '评分', type: 'readonly', value: ctx.score},
                    {id: 'scoreAnalysis', label: '分析内容', type: 'textarea', value: ctx.analysis, readOnly: true},
                ],
                errors: [],
                dirty: false,
            };
        },
        actions: () => [{id: 'form.cancel', label: '关闭', group: 'form'}],
        handlers: {
            'form.cancel': () => {
                read().close();
                return '已关闭计划得分';
            },
        },
        guide: {
            summary: '计划得分：展示当前排产结果的总分与逐项分析',
            cautions: ['这是只读弹窗；重新算分请回页面点「计算得分」'],
        },
    };
}
