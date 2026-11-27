import React, {useCallback, useEffect, useState} from 'react';
import {App, Button, Space, Spin} from 'antd';
import {ArrowLeftOutlined, PrinterOutlined, ReloadOutlined} from '@ant-design/icons';
import {dyOrderApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CHECK_TYPE} from '../../constants';
import {DyOrderInfoMain} from './DyOrderInfoMain.tsx';
import {DyOrderInfoSide} from './DyOrderInfoSide.tsx';
import './detail.css';
import type {DyOrderCheckData, DyOrderErrData, DyOrderInfo} from "@/api/schemas/plm/dyOrder.ts";

type Props = {
    /** 要看的单据主键。打开那一刻就固定，不跟列表选中行漂移 */
    dyOrderID: string;
    onBack: () => void;
};

/**
 * 打样单详情视图。
 *
 * 它是**同一路由内的另一个视图**，不是独立菜单页：旧系统也没有详情菜单，
 * 入口就是双击列表行。所以这里不给它自己的 View / 页签，只做条件渲染。
 */
export const DyOrderInfoView: React.FC<Props> = ({dyOrderID, onBack}) => {
    const {message} = App.useApp();
    const [detail, setDetail] = useState<DyOrderInfo | null>(null);
    const [checkRecords, setCheckRecords] = useState<DyOrderCheckData[]>([]);
    const [errorRecords, setErrorRecords] = useState<DyOrderErrData[]>([]);
    const [loading, setLoading] = useState(false);
    const [printing, setPrinting] = useState(false);

    const load = useCallback(async () => {
        if (!dyOrderID) return;
        setLoading(true);
        try {
            /*
             * 主数据失败就没有详情可看，必须报错；
             * 记录类接口失败只影响对应区块，用 allSettled 兜住，不让整页空白。
             */
            const [info, board, td, customer, errors] = await Promise.allSettled([
                dyOrderApi.info(dyOrderID),
                dyOrderFlowApi.checkData(dyOrderID, CHECK_TYPE.BOARD),
                dyOrderFlowApi.checkData(dyOrderID, CHECK_TYPE.TD),
                dyOrderFlowApi.checkData(dyOrderID, CHECK_TYPE.CUSTOMER),
                dyOrderFlowApi.errDataList(dyOrderID),
            ]);

            if (info.status === 'rejected') {
                throw info.reason;
            }
            setDetail(info.value.data ?? null);

            const pick = (result: PromiseSettledResult<{ data?: DyOrderCheckData[] }>) =>
                result.status === 'fulfilled' ? (result.value.data ?? []) : [];
            setCheckRecords([...pick(board), ...pick(td), ...pick(customer)]);
            setErrorRecords(
                errors.status === 'fulfilled' ? (errors.value.data ?? []) : [],
            );
        } catch (error) {
            void message.error(ErrorMessage(error, '加载打样单详情失败'));
        } finally {
            setLoading(false);
        }
    }, [message, dyOrderID]);

    useEffect(() => {
        void load();
    }, [load]);

    /**
     * 打印。
     *
     * `printing` 只是让「打印中」的按钮禁用，避免连点；真正的范围控制靠
     * `detail.css` 里 `@media print` + `#dy-print-root`，与这个 state 无关。
     */
    const handlePrint = useCallback(() => {
        if (!detail) return;
        setPrinting(true);
        // 等一帧，确保打印态下的隐藏类先落到 DOM 上
        window.requestAnimationFrame(() => {
            window.print();
        });
    }, [detail]);

    useEffect(() => {
        const done = () => setPrinting(false);
        window.addEventListener('afterprint', done);
        return () => window.removeEventListener('afterprint', done);
    }, []);

    return (
        <div style={{display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0}}>
            <Space className="dy-no-print" style={{padding: '0 12px 8px'}}>
                <Button icon={<ArrowLeftOutlined/>} onClick={onBack}>返回列表</Button>
                <Button icon={<ReloadOutlined/>} onClick={() => void load()}>刷新</Button>
                <Button type="primary" icon={<PrinterOutlined/>} disabled={!detail || printing} onClick={handlePrint}>
                    打印
                </Button>
            </Space>
            <Spin spinning={loading}>
                {detail
                    ? (
                        <div className="dy-detail">
                            <DyOrderInfoMain detail={detail}/>
                            <DyOrderInfoSide
                                detail={detail}
                                checkRecords={checkRecords}
                                errorRecords={errorRecords}
                            />
                        </div>
                    )
                    : <div style={{padding: 24, color: '#9ca3af'}}>暂无数据</div>}
            </Spin>
        </div>
    );
};
