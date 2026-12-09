import type {CommandContext, CommandFactory} from '@/components/commands';

export type WeavingCapacityCommandDeps = {
    orderCode: string;
    openOrderSetting: () => void;
    openOrderDetail: () => void;
};

export type WeavingCapacityCommandContext = CommandContext<WeavingCapacityCommandDeps>;
export type WeavingCapacityCommandFactory = CommandFactory<WeavingCapacityCommandContext>;
