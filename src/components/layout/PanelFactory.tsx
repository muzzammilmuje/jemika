// import removed
import { Layout, Model, TabNode } from 'flexlayout-react';
import 'flexlayout-react/style/dark.css';
import { Sidebar } from './Sidebar';
import { ErrorBoundary } from './ErrorBoundary';
import { FilePreview } from './FilePreview';
import { MetadataPanel } from './MetadataPanel';
import { RelationsPanel } from './RelationsPanel';
import { GraphView } from '../graph/GraphView';

// Initial default layout
const json = {
  global: {
    tabEnableClose: false,
    tabEnableRename: false,
  },
  borders: [],
  layout: {
    type: 'row',
    weight: 100,
    children: [
      {
        type: 'tabset',
        weight: 20,
        children: [
          {
            type: 'tab',
            name: 'Vault',
            component: 'sidebar',
          },
        ],
      },
      {
        type: 'tabset',
        weight: 60,
        children: [
          {
            type: 'tab',
            name: 'Editor',
            component: 'editor',
          },
          {
            type: 'tab',
            name: 'Global Graph',
            component: 'graph',
          },
        ],
      },
      {
        type: 'tabset',
        weight: 20,
        children: [
          {
            type: 'tab',
            name: 'Info',
            component: 'metadata',
          },
          {
            type: 'tab',
            name: 'Relations',
            component: 'relations',
          },
        ],
      },
    ],
  },
};

const model = Model.fromJson(json);

export function PanelFactory() {
  const factory = (node: TabNode) => {
    const component = node.getComponent();
    
    switch (component) {
      case 'sidebar':
        return <ErrorBoundary><Sidebar /></ErrorBoundary>;
      case 'editor':
        return <FilePreview />;
      case 'metadata':
        return <MetadataPanel />;
      case 'relations':
        return <RelationsPanel />;
      case 'graph':
        return <GraphView />;
      default:
        return <div>Unknown Component</div>;
    }
  };

  return (
    <div className="w-full h-screen bg-neutral-950">
      <Layout model={model} factory={factory} />
    </div>
  );
}
