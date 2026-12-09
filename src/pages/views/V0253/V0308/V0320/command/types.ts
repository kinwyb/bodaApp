import type {CommandContext, CommandFactory} from '@/components/commands';

export type WeavingOutCommandDeps = {
    orderCode: string;
    openOrderDetail: () => void;
};

export type WeavingOutCommandContext = CommandContext<WeavingOutCommandDeps>;
export type WeavingOutCommandFactory = CommandFactory<WeavingOutCommandContext>;
