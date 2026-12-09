import {useMemo} from 'react';
import type {CommandItem} from '@/components/CommandBar';
import {useCommandGroups} from '@/components/commands';
import {orderDetailCommand} from './orderDetail';
import {orderSettingCommand} from './orderSetting';
import type {
    WeavingCapacityCommandContext,
    WeavingCapacityCommandFactory,
} from './types';

export type {
    WeavingCapacityCommandContext,
    WeavingCapacityCommandDeps,
} from './types';

const COMMAND_ORDER = ['orderSetting', 'orderDetail'] as const;

const commandFactories: WeavingCapacityCommandFactory[] = [
    orderSettingCommand,
    orderDetailCommand,
];

export function useWeavingCapacityCommands(
    context: WeavingCapacityCommandContext,
): CommandItem[] {
    const groups = useMemo(() => [{context, factories: commandFactories}], [context]);
    return useCommandGroups(groups, {order: COMMAND_ORDER});
}
