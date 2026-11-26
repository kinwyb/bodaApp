/** 锁定计划条的右上角锁标识：按条矩形实时定位，点击解锁。 */
import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import type { Gantt } from '@visactor/vtable-gantt';
import { useI18n } from '@/i18n/context';

type LockItem = {
    key: string;
    left: number;
    top: number;
    record: Record<string, unknown>;
};

export function GanttLockBadges({
    ganttRef,
    lockField = 'Locked',
    onToggle,
}: {
    ganttRef: RefObject<Gantt | null>;
    lockField?: string;
    onToggle?: (record: Record<string, unknown>, locked: boolean) => void;
}) {
    const { t } = useI18n();
    const [items, setItems] = useState<LockItem[]>([]);
    useEffect(() => {
        let raf = 0;
        let last = 0;
        const loop = (time: number) => {
            raf = requestAnimationFrame(loop);
            if (time - last < 120) return;
            last = time;
            const gantt = ganttRef.current;
            if (!gantt) return;
            const next: LockItem[] = [];
            (gantt.records as Record<string, unknown>[]).forEach((parent, i) => {
                ((parent.children ?? []) as Record<string, unknown>[]).forEach((child, j) => {
                    if (!child[lockField]) return;
                    const rect = gantt.getTaskBarRelativeRect(i, j);
                    if (!rect) return;
                    next.push({
                        key: String(child.ID ?? `${i}-${j}`),
                        left: rect.left + rect.width - 13,
                        top: Math.max(0, rect.top - 7),
                        record: child,
                    });
                });
            });
            setItems(next);
        };
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
    }, [ganttRef, lockField]);

    return (
        <>
            {items.map((item) => (
                <span
                    key={item.key}
                    title={t('已锁定，点击解锁')}
                    onClick={() => onToggle?.(item.record, false)}
                    style={{
                        position: 'absolute',
                        left: item.left,
                        top: item.top,
                        zIndex: 5,
                        cursor: 'pointer',
                        fontSize: 11,
                        lineHeight: '14px',
                        padding: '0 2px',
                        background: '#fff',
                        border: '1px solid #d9d9d9',
                        borderRadius: 3,
                        pointerEvents: 'auto',
                    }}
                >
                    🔒
                </span>
            ))}
        </>
    );
}
