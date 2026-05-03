import { ICommandPalette, MainAreaWidget, ReactWidget } from '@jupyterlab/apputils';
import { ILauncher } from '@jupyterlab/launcher';
import * as React from 'react';
import { DashboardPanel } from './panels/DashboardPanel';
const COMMAND_ID = 'metagen-report:open-dashboard';
const COMMAND_ALIAS_ID = 'metagen-report:open-dashboard-cn';
class DashboardWidget extends ReactWidget {
    render() {
        return React.createElement(DashboardPanel);
    }
}
const plugin = {
    id: 'metagen-report-plugin:plugin',
    description: '宏基因组报告工作台扩展',
    autoStart: true,
    requires: [ICommandPalette],
    optional: [ILauncher],
    activate: (app, palette, launcher) => {
        const { commands, shell } = app;
        let widget = null;
        let autoOpened = false;
        const openDashboard = () => {
            if (widget && !widget.isDisposed) {
                shell.activateById(widget.id);
                return;
            }
            const content = new DashboardWidget();
            content.addClass('jp-metagen-dashboard-widget');
            content.node.style.height = '100%';
            content.node.style.minHeight = '0';
            content.node.style.overflowY = 'auto';
            content.node.style.overflowX = 'hidden';
            widget = new MainAreaWidget({ content });
            widget.id = 'metagen-report-dashboard';
            widget.addClass('jp-metagen-dashboard-shell');
            widget.node.style.height = '100%';
            widget.node.style.minHeight = '0';
            widget.node.style.overflowY = 'auto';
            widget.node.style.overflowX = 'hidden';
            widget.title.label = '宏基因组报告工作台 vNext';
            widget.title.closable = true;
            widget.disposed.connect(() => {
                widget = null;
            });
            shell.add(widget, 'main');
            shell.activateById(widget.id);
        };
        commands.addCommand(COMMAND_ID, {
            label: '宏基因组报告工作台 vNext',
            caption: '打开宏基因组报告工作台',
            execute: openDashboard
        });
        commands.addCommand(COMMAND_ALIAS_ID, {
            label: '打开宏基因组报告工作台 vNext',
            caption: '宏基因组报告分析工作区',
            execute: openDashboard
        });
        palette.addItem({ command: COMMAND_ID, category: '宏基因组报告' });
        palette.addItem({ command: COMMAND_ALIAS_ID, category: '宏基因组报告' });
        if (launcher) {
            launcher.add({
                command: COMMAND_ID,
                category: '其他',
                rank: 10
            });
        }
        console.log('[metagen-report] plugin activated');
        if (!autoOpened) {
            autoOpened = true;
            window.setTimeout(() => {
                void app.restored.then(() => {
                    openDashboard();
                });
            }, 300);
        }
    }
};
export default plugin;
