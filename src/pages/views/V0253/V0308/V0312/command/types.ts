import type {CommandContext, CommandFactory} from '@/components/commands';

export type SewingCapacityCommandDeps = {
    orderCode: string;
    openOrderSetting: () => void;
    openOrderDetail: () => void;
};

export type SewingCapacityCommandContext = CommandContext<SewingCapacityCommandDeps>;
export type SewingCapacityCommandFactory = CommandFactory<SewingCapacityCommandContext>;
