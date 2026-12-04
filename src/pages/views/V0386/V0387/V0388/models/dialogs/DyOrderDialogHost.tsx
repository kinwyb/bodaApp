import React from 'react';
import type {DySimpleType} from '@/api/schemas/plm/dyOrder.ts';
import {CHECK_TYPE} from '../../constants';
import {type SimpleSettingKind, SimpleSettingModal} from './SimpleSettingModal';
import {AssignTdModal} from './AssignTdModal';
import {AttachModal} from './AttachModal';
import {AuthModal} from './AuthModal';
import {CheckModal} from './CheckModal';
import {DifficultyModal} from './DifficultyModal';
import {DyeCheckModal} from './DyeCheckModal';
import {PlanDateModal} from './PlanDateModal';
import {QuotationModal} from './QuotationModal';
import {TDQualityModal} from './TDQualityModal.tsx';
import {UpdateSewItemsModal} from './UpdateSewItemsModal';
import {WorkPriceModal} from './WorkPriceModal';
import {DyOrderEdit} from '../form/DyOrderEdit.tsx';
import type {DyOrderDialogState} from './useDyOrderDialogState.ts';

type Props = {
    /**
     * 本页签的完整 View。
     *
     * 列表与详情是两个页面实例（各自的页签），弹窗桥按 view 索引 —— 传错的话
     * 弹窗的快照会挂到另一个页签上，agent 看到的当前页与实际不符。
     */
    view: string;
    /** `useDayangDialogState()` 的返回值：状态与开关都在里面 */
    dialogs: DyOrderDialogState;
    simpleTypes?: DySimpleType[];
    productTypes?: string[];
    /** 单行弹窗保存成功：页面负责关窗 + 重拉数据 */
    onDialogSaved: () => void;
    /** 表单（新增/编辑/复制）保存成功：同上 */
    onFormSaved: () => void;
};

/**
 * 打样单的全部弹窗（新增编辑表单 + 12 个单行弹窗）。
 *
 * 列表页签和详情页签都要开这同一批弹窗，所以 JSX 只写一份：
 * 页面持有 `useDayangDialogState()`，把它和保存回调交给这个组件。
 *
 * 「打开哪个弹窗、作用在哪一行」完全是页面的事 —— 列表页按选中行/勾选集，
 * 详情页按当前这张单。
 */
export const DyOrderDialogHost: React.FC<Props> = ({
                                                       view,
                                                       dialogs,
                                                       simpleTypes,
                                                       productTypes,
                                                       onDialogSaved,
                                                       onFormSaved,
                                                   }) => {
    const {dialogKind, dialogRow, dialogRows, closeDialog} = dialogs;

    /** 四个设置型弹窗共用一个组件，这里把 kind 收窄成它认的类型 */
    const simpleKind: SimpleSettingKind | null =
        dialogKind === 'category' || dialogKind === 'tdPlate' || dialogKind === 'special' || dialogKind === 'fabric'
            ? dialogKind
            : null;

    return (
        <>
            <DyOrderEdit
                view={view}
                open={dialogs.formOpen}
                mode={dialogs.formMode}
                row={dialogs.formMode === 'add' ? null : dialogs.formRow}
                simpleTypes={simpleTypes}
                productTypes={productTypes}
                onCancel={dialogs.closeForm}
                onSaved={onFormSaved}
            />
            <DifficultyModal
                view={view}
                open={dialogKind === 'difficulty'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <WorkPriceModal
                view={view}
                open={dialogKind === 'workPrice'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <AttachModal
                view={view}
                open={dialogKind === 'uploadAttach'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <SimpleSettingModal
                view={view}
                open={simpleKind !== null}
                kind={simpleKind}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <CheckModal
                view={view}
                open={dialogKind === 'boardCheck'}
                checkType={CHECK_TYPE.BOARD}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <CheckModal
                view={view}
                open={dialogKind === 'customerQuality'}
                checkType={CHECK_TYPE.CUSTOMER}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <TDQualityModal
                view={view}
                open={dialogKind === 'tdQuality'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <PlanDateModal
                view={view}
                open={dialogKind === 'planDate'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <AssignTdModal
                view={view}
                open={dialogKind === 'assignTD'}
                rows={dialogRows}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <AuthModal
                view={view}
                open={dialogKind === 'auth'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <QuotationModal
                view={view}
                open={dialogKind === 'quotation'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <DyeCheckModal
                view={view}
                open={dialogKind === 'dyeCheck'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
            <UpdateSewItemsModal
                view={view}
                open={dialogKind === 'updateSewItems'}
                row={dialogRow}
                onClose={closeDialog}
                onSaved={onDialogSaved}
            />
        </>
    );
};
