import React, {useMemo} from 'react';
import {type Part} from '@/api';
import type {AppColumnDef} from '@/components/grid-table';
import {QuickSelectView, type QuickSelectViewProps} from '@/components/QuickSelectModal';
import {RegisterInputModal, type RegisterModalProps} from '@/components/registerModal';
import {usePageI18n} from '@/i18n/context';
import {loadPartOptions} from './partDirectory';

/**
 * 部位选择弹窗的编辑器注册名。
 *
 * 同一页面可能出现多个实例（比如只读页与编辑弹窗同时存在），
 * 调用方应该用 `scopedEditorKey(PART_SELECT_EDITOR, useEditorScope())` 拼一个实例级名字。
 */
export const PART_SELECT_EDITOR = 'part-select';

/** 弹窗视图的 props：只留「打开时带进来的关键字」，列与取数在下面固定 */
type PartSelectViewProps = Pick<QuickSelectViewProps<Part>, 'defaultKeyword'>;

const PartSelectView: React.FC<PartSelectViewProps & {onSelect: (part: Part) => void}> = (props) => {
    const {t} = usePageI18n();
    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'Code', title: t('部位编码'), width: 150},
        {field: 'Name', title: t('部位名称'), width: 200},
    ], [t]);

    return (
        <QuickSelectView<Part>
            columns={columns}
            rowKey="Code"
            loadData={loadPartOptions}
            searchFields={['Code', 'Name']}
            searchPlaceholder={t('按部位编码或名称过滤')}
            emptyTip={t('没有匹配的部位')}
            selectText={t('选择')}
            {...props}
        />
    );
};

type Props = RegisterModalProps<Part, PartSelectViewProps> & {
    /** 编辑器注册名，默认 `PART_SELECT_EDITOR`；多实例场景传 scopedEditorKey */
    editorKey?: string;
};

/**
 * 部位选择弹窗（数据来自部位档案 `/plm/base/parts?partType=2`）。
 *
 * 两种用法：
 *
 * 1. **编辑器模式**（`isEditor` + `editorKey`）：挂到可编辑表格的某一列上，
 *    格子里点放大镜打开弹窗、选一行回填；这是 V0390 尺寸规格表选部位用的方式。
 * 2. 独立模式：外部用 `open` 控制，`onSelect` 拿选中行自己处理。
 *
 * 选中的是整行 `Part`，调用方按需要取 `Code`（部位编码）与 `Name`（部位名称）回填。
 */
export const PartSelectModal: React.FC<Props> = ({editorKey = PART_SELECT_EDITOR, ...rest}) => {
    const {t} = usePageI18n();
    return (
        <RegisterInputModal<Part, PartSelectViewProps>
            title={t('选择部位')}
            editorKey={editorKey}
            editorPlaceholder={t('部位')}
            // 两列的小表：760 偏大，520 够看完整部位名
            width={520}
            // 表格是 canvas，容器没有确定高度就画不出来；够看十来行，再多在表格内部滚
            height={400}
            // 编辑器模式下点放大镜时，把格子里已经敲进去的文字带进弹窗的搜索框，
            // 用户不用把刚输的东西再打一遍
            updateViewProps={(_viewProps, _row, keyword) => ({defaultKeyword: keyword ?? ''})}
            View={PartSelectView}
            {...rest}
        />
    );
};

export default PartSelectModal;
