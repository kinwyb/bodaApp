/**
 * 甘特图控件演示入口（仅开发用，不参与生产构建）。
 * 打开方式：npm run dev 后访问 /src/components/gantt/demo/index.html
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { LocaleProvider } from '@/i18n/provider';
import Demo from './Demo';

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ConfigProvider locale={zhCN}>
            {/* antd App 会包一层 height:auto 的 div，撑满高度才能把 100% 高度链传下去 */}
            <LocaleProvider>
                <App style={{ height: '100%' }}>
                    <Demo />
                </App>
            </LocaleProvider>
        </ConfigProvider>
    </StrictMode>,
);
