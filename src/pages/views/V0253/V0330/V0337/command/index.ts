import {useMemo} from 'react';
import type {CommandItem} from '@/components/CommandBar';
import {useCommandGroups} from '@/components/commands';
import {calcScoreCommand} from './calcScore';
import {changeWorkLineCommand} from './changeWorkLine';
import {planListCommand} from './planList';
import {refreshCommand} from './refresh';
import {resetCommand} from './reset';
import {weightCommand} from './weight';
import type {AutoPlanCommandContext, AutoPlanCommandFactory} from './types';

export type {AutoPlanCommandContext, AutoPlanCommandDeps} from './types';

const COMMAND_ORDER = [
    'planList',
    'changeWorkLine',
    'refresh',
    'weight',
    'calcScore',
    'reset',
] as const;

const commandFactories: AutoPlanCommandFactory[] = [
    planListCommand,
    changeWorkLineCommand,
    refreshCommand,
    weightCommand,
    calcScoreCommand,
    resetCommand,
];

export function useAutoPlanCommands(context: AutoPlanCommandContext): CommandItem[] {
    const groups = useMemo(() => [{context, factories: commandFactories}], [context]);
    return useCommandGroups(groups, {order: COMMAND_ORDER});
}
