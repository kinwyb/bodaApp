import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Button, Divider, Input, InputNumber, Popover, Select, Space, Tag, Tooltip } from 'antd';
import {DateRangePicker} from '@/components/DateRangePicker';
import { FilterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { DateRangeMatcher, FilterType } from './columnBuilder';
// 空条件判定与「过滤时跳过该字段」共用同一份实现（见 filtering.ts）：
// 各写一套会出现「标签上写着筛了、数据却没变」这类对不上的情况
import { isEmptyFilterCondition as isEmpty, normalizeBooleanFilterValue } from './filtering';
import { usePageI18n } from '@/i18n/context';
import type { Translate } from '@/i18n';

/** 可筛选的列：类型决定用哪种筛选控件。通常不用手写 —— FilterTable 从列定义的 `filterType` 自动收集 */
export interface FilterField {
  field: string;
  title: string;
  /** enum 多选（候选项按当前页数据去重）、boolean 单选是 / 否、date / number 区间、text 包含 */
  type: FilterType;
  /**
   * 配了它 = 这条筛选覆盖 `[field, rangeEnd]` 两列（如开始日期 ~ 结束日期），
   * 判定交给 `match`（默认区间相交）。由列上的 `filterRangeEnd` 收集而来。
   */
  rangeEnd?: string;
  /** 两列合并时的自定义命中口径；不传 = 区间相交 */
  match?: DateRangeMatcher;
  /** 命中口径的人话说明：挂在行标签的悬停提示上，比如「与『开始日期 ~ 结束日期』有交集」 */
  hit?: string;
}

/** 单个字段的筛选条件 */
export interface FilterCondition {
  /** enum 选中值 */
  values?: string[];
  /** 区间下限（date 为 YYYY-MM-DD，number 为数值） */
  min?: string | number;
  /** 区间上限 */
  max?: string | number;
  /** text 包含 */
  text?: string;
}

/** 整体筛选条件：字段名 -> 条件 */
export type FilterModel = Record<string, FilterCondition>;

export interface TableFilterProps {
  fields: FilterField[];
  /** enum 候选项：字段名 -> 去重后的值 */
  options?: Record<string, Array<string | number>>;
  value: FilterModel;
  onChange: (value: FilterModel) => void;
  /** 渲染在筛选按钮右侧的附加内容（如导出按钮），排在条件标签之前 */
  extra?: React.ReactNode;
}

/** true / false 是机器值，界面上统一说「是 / 否」 */
function describeBooleanValue(value: string, t: Translate): string {
  const normalized = normalizeBooleanFilterValue(value);
  if (normalized === 'true') return t('是');
  if (normalized === 'false') return t('否');
  return value;
}

/** 条件摘要，用于展示成标签 */
function describe(condition: FilterCondition, field: FilterField, t: Translate): string {
  if (field.type === 'enum') {
    return (condition.values ?? []).join('、');
  }
  if (field.type === 'boolean') {
    const values = condition.values ?? [];
    return values.map((value) => describeBooleanValue(value, t)).join('、');
  }
  if (field.type === 'text') return `包含「${condition.text}」`;
  if (field.type === 'date') {
    if (condition.min && condition.max) return `${condition.min} ~ ${condition.max}`;
    return condition.min ? `≥ ${condition.min}` : `≤ ${condition.max}`;
  }
  if (condition.min !== undefined && condition.max !== undefined && String(condition.min) === String(condition.max)) {
    return `= ${condition.min}`;
  }
  if (condition.min !== undefined && condition.max !== undefined) return `${condition.min} ~ ${condition.max}`;
  return condition.min !== undefined ? `≥ ${condition.min}` : `≤ ${condition.max}`;
}

/**
 * 数字区间只填了一端时，把这一端补到另一端。
 *
 * 用户只想筛一个具体值（如「数量 = 5」）时只填最小或只填最大就够了，
 * 补成 [5, 5] 后过滤、标签、桥快照都按等值处理，不用两端各填一遍。
 * `0` 是有效值，判空不能用 `!condition.min`。
 */
function fillNumberBounds(condition: FilterCondition): FilterCondition {
  const noMin = condition.min === undefined || condition.min === '';
  const noMax = condition.max === undefined || condition.max === '';
  if (noMin === noMax) return condition;
  return noMin ? { ...condition, min: condition.max } : { ...condition, max: condition.min };
}

/**
 * 通用筛选条：按列的筛选类型自动生成对应控件。
 * - enum：多选，候选项从后端返回的去重值里取
 * - boolean：单选「是 / 否」，值仍是 true / false / 1 / 0
 * - date / number：区间
 * - text：包含
 *
 * 日期列带 `rangeEnd` 时是「两列合成的一个区间」（开始 ~ 结束），判定口径见 `match` / `hit`。
 */
export const TableFilter: React.FC<TableFilterProps> = ({ fields, options, value, onChange, extra }) => {
  const { t } = usePageI18n();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<FilterModel>(value);

  // 每次打开时用外部条件初始化草稿，避免未点确定也生效
  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  const activeFields = useMemo(() => fields.filter((item) => !isEmpty(value[item.field])), [fields, value]);

  const fieldTypes = useMemo(() => new Map(fields.map((item) => [item.field, item.type])), [fields]);

  const patch = useCallback((field: string, condition: FilterCondition) => {
    setDraft((prev) => ({ ...prev, [field]: condition }));
  }, []);

  const renderControl = (item: FilterField) => {
    const condition = draft[item.field] ?? {};
    if (item.type === 'enum') {
      return (
        <Select
          mode="multiple"
          allowClear
          maxTagCount="responsive"
          style={{ width: '100%' }}
          placeholder={t('全部')}
          value={condition.values}
          options={(options?.[item.field] ?? []).map((v) => ({ value: String(v), label: String(v) }))}
          onChange={(values: string[]) => patch(item.field, { values })}
        />
      );
    }
    if (item.type === 'boolean') {
      return (
        <Select
          allowClear
          style={{ width: '100%' }}
          placeholder={t('全部')}
          value={condition.values?.[0]}
          options={[
            { value: 'true', label: t('是') },
            { value: 'false', label: t('否') },
          ]}
          onChange={(value: string | undefined) =>
            patch(item.field, { values: value ? [value] : [] })
          }
        />
      );
    }
    if (item.type === 'date') {
      return (
        <DateRangePicker
          style={{ width: '100%' }}
          value={[
            condition.min ? dayjs(String(condition.min)) : null,
            condition.max ? dayjs(String(condition.max)) : null,
          ]}
          onChange={(range) =>
            patch(item.field, {
              min: range?.[0]?.format('YYYY-MM-DD'),
              max: range?.[1]?.format('YYYY-MM-DD'),
            })
          }
        />
      );
    }
    if (item.type === 'number') {
      return (
        <Space.Compact style={{ width: '100%' }}>
          <InputNumber
            style={{ width: '50%' }}
            placeholder="最小"
            value={condition.min as number}
            onChange={(v) => patch(item.field, { ...condition, min: v ?? undefined })}
          />
          <InputNumber
            style={{ width: '50%' }}
            placeholder="最大"
            value={condition.max as number}
            onChange={(v) => patch(item.field, { ...condition, max: v ?? undefined })}
          />
        </Space.Compact>
      );
    }
    return (
      <Input
        allowClear
        placeholder={t('包含关键字')}
        value={condition.text}
        onChange={(event) => patch(item.field, { text: event.target.value })}
      />
    );
  };

  const panel = (
    <div className="table-filter-panel">
      <div className="table-filter-rows">
        {fields.map((item) => {
          const label = <span className="table-filter-label">{item.title}</span>;
          return (
            <div key={item.field} className="table-filter-row">
              {/* 命中口径（相交 / 自定义）在控件上长得一样，只能靠悬停说明；没配就直接渲染，别白包一层 */}
              {item.hit ? <Tooltip title={item.hit}>{label}</Tooltip> : label}
              <div className="table-filter-control">{renderControl(item)}</div>
            </div>
          );
        })}
      </div>
      <Divider style={{ margin: '4px 0 12px' }} />
      <div className="table-filter-actions">
        <Button
          size="small"
          onClick={() => {
            setDraft({});
            onChange({});
            setOpen(false);
          }}
        >
          {t('清空')}
        </Button>
        <Button
          size="small"
          type="primary"
          onClick={() => {
            const next: FilterModel = {};
            Object.entries(draft).forEach(([field, condition]) => {
              if (isEmpty(condition)) return;
              next[field] = fieldTypes.get(field) === 'number' ? fillNumberBounds(condition) : condition;
            });
            onChange(next);
            setOpen(false);
          }}
        >
          {t('确定')}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="table-filter">
      <Popover
        open={open}
        onOpenChange={setOpen}
        trigger="click"
        placement="bottomLeft"
        content={panel}
      >
        <Badge count={activeFields.length} size="small">
          {/* 不设 size：默认尺寸与工具栏里的分组按钮 / 搜索框对齐（曾是 small，明显矮一截） */}
          <Button icon={<FilterOutlined />}>
            {t('筛选')}
          </Button>
        </Badge>
      </Popover>

      {extra}

      {activeFields.map((item) => (
        <Tag
          key={item.field}
          closable
          onClose={() => {
            const next = { ...value };
            delete next[item.field];
            onChange(next);
          }}
        >
          {item.title}：{describe(value[item.field], item, t)}
        </Tag>
      ))}

      {activeFields.length > 0 && (
        <Button size="small" type="link" onClick={() => onChange({})}>
          {t('清空筛选')}
        </Button>
      )}
    </div>
  );
};
