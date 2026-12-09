import {useMemo} from 'react';
import type {CommandItem} from '@/components/CommandBar';
import {useCommandGroups} from '@/components/commands';
import {orderDetailCommand} from './orderDetail';
import {orderSettingCommand} from './orderSetting';
import type {SewingCapacityCommandContext, SewingCapacityCommandFactory} from './types';

export type {SewingCapacityCommandContext, SewingCapacityCommandDeps} from './types';

const COMMAND_ORDER = ['orderSetting', 'orderDetail'] as const;
const commandFactories: SewingCapacityCommandFactory[] = [orderSettingCommand, orderDetailCommand];

export function useSewingCapacityCommands(context: SewingCapacityCommandContext): CommandItem[] {
    const groups = useMemo(() => [{context, factories: commandFactories}], [context]);
    return useCommandGroups(groups, {order: COMMAND_ORDER});
}
