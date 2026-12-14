import React, {useCallback} from 'react';
import {Button} from 'antd';
import {resourceUrl, type Style} from '@/api';
import {usePageI18n} from '@/i18n/context';
import {formatDateTime, toStringOrEmpty} from '@/utils';

/**
 * 款式卡片。
 *
 * 布局照旧站：左侧文字（款号 / 名称 / 创建时间 / NC 编码）+ 右侧缩略图，
 * 中间四格字段，底部「编辑 / 删除」。点卡片主体进详情（只读），
 * 底部按钮要 `stopPropagation`，否则点删除会顺便把详情打开。
 */

export type StyleCardProps = {
    record: Style;
    /** 有款式编辑权限才渲染「编辑」 */
    canEdit: boolean;
    /** 有款式删除权限才渲染「删除」 */
    canDelete: boolean;
    onOpen: (record: Style) => void;
    onEdit: (record: Style) => void;
    onRemove: (record: Style) => void;
};

export const StyleCard: React.FC<StyleCardProps> = ({record, canEdit, canDelete, onOpen, onEdit, onRemove}) => {
    const {t} = usePageI18n();

    const handleOpen = useCallback(() => onOpen(record), [onOpen, record]);
    const handleEdit = useCallback((event: React.MouseEvent) => {
        event.stopPropagation();
        onEdit(record);
    }, [onEdit, record]);
    const handleRemove = useCallback((event: React.MouseEvent) => {
        event.stopPropagation();
        onRemove(record);
    }, [onRemove, record]);

    const image = toStringOrEmpty(record.Image);

    return (
        <div className="v0438-card" onClick={handleOpen}>
            <div className="v0438-card-top">
                <div className="v0438-card-text">
                    <div className="v0438-card-code">
                        {t('款号')}：{toStringOrEmpty(record.StyleCode)}
                    </div>
                    <div className="v0438-card-name">{toStringOrEmpty(record.StyleName) || '-'}</div>
                    <div className="v0438-card-meta">{formatDateTime(record.CreateTime)}</div>
                    <div className="v0438-card-meta">
                        {t('NC编码')}：{toStringOrEmpty(record.MaterialCode) || '-'}
                    </div>
                </div>
                <div className="v0438-card-image">
                    {image
                        ? <img src={resourceUrl(image)} alt={toStringOrEmpty(record.StyleName) || t('款式图')}/>
                        : <span>{t('暂无图片')}</span>}
                </div>
            </div>
            <div className="v0438-card-fields">
                <div className="v0438-card-field">
                    {t('物料分类')}：{toStringOrEmpty(record.MaterialClassName) || '-'}
                </div>
                <div className="v0438-card-field">
                    {t('产品类型')}：{toStringOrEmpty(record.StyleType) || '-'}
                </div>
                <div className="v0438-card-field">
                    {t('业务组')}：{toStringOrEmpty(record.Department) || '-'}
                </div>
                <div className="v0438-card-field">
                    {t('客户简称')}：{toStringOrEmpty(record.Customer) || '-'}
                </div>
            </div>
            {/* 两个按钮都没权限时连分隔线一起收掉，卡片只保留「点开看详情」 */}
            {(canEdit || canDelete) && (
                <div className="v0438-card-actions">
                    {canEdit
                        ? <Button size="small" type="primary" onClick={handleEdit}>{t('编辑')}</Button>
                        : null}
                    {canDelete
                        ? <Button size="small" danger onClick={handleRemove}>{t('删除')}</Button>
                        : null}
                </div>
            )}
        </div>
    );
};
