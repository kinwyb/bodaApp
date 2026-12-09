import {useMemo} from 'react';
import type {CommandItem} from '@/components/CommandBar';
import {useCommandGroups} from '@/components/commands';
import {orderDetailCommand} from './orderDetail';
import type {WeavingOutCommandContext, WeavingOutCommandFactory} from './types';

export type {WeavingOutCommandContext, WeavingOutCommandDeps} from './types';

const COMMAND_ORDER = ['orderDetail'] as const;
const commandFactories: WeavingOutCommandFactory[] = [orderDetailCommand];

export function useWeavingOutCommands(context: WeavingOutCommandContext): CommandItem[] {
    const groups = useMemo(() => [{context, factories: commandFactories}], [context]);
    return useCommandGroups(groups, {order: COMMAND_ORDER});
}
