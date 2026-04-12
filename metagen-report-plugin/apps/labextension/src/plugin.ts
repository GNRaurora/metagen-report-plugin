import { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette, MainAreaWidget, ReactWidget } from '@jupyterlab/apputils';
import * as React from 'react';
import { DashboardPanel } from './panels/DashboardPanel';

const COMMAND_ID = 'metagen-report:open-dashboard';

class DashboardWidget extends ReactWidget {
  render(): React.ReactElement<any> {
    return <DashboardPanel />;
  }
}

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'metagen-report-plugin:plugin',
  description: 'Metagenomics report dashboard plugin',
  autoStart: true,
  requires: [ICommandPalette],
  activate: (app: JupyterFrontEnd, palette: ICommandPalette) => {
    const { commands, shell } = app;

    commands.addCommand(COMMAND_ID, {
      label: 'Open Metagen Report Dashboard',
      execute: () => {
        const content = new DashboardWidget();
        content.addClass('jp-metagen-dashboard-widget');

        const widget = new MainAreaWidget({ content });
        widget.id = 'metagen-report-dashboard';
        widget.title.label = 'Metagen Report Dashboard';
        widget.title.closable = true;

        shell.add(widget, 'main');
        shell.activateById(widget.id);
      }
    });

    palette.addItem({ command: COMMAND_ID, category: 'Metagenomics' });
    console.log('[metagen-report] plugin activated');
  }
};

export default plugin;
