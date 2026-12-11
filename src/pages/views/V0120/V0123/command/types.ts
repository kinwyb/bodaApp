import type {CommandContext, CommandFactory} from '@/components/commands';
import type {ProductionMonitorRow} from '../types';

export type ProductionMonitorCommandDeps = {
    editing: boolean;
    saving: boolean;
    selectionCount: number;
    getSelectedRows: () => ProductionMonitorRow[];
    toggleEditing: () => Promise<boolean>;
    reload: () => Promise<void>;
};

export type ProductionMonitorCommandContext = CommandContext<ProductionMonitorCommandDeps>;
export type ProductionMonitorCommandFactory = CommandFactory<ProductionMonitorCommandContext>;
