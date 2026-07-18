// import removed
import { Layout, Model, TabNode } from 'flexlayout-react';
import 'flexlayout-react/style/dark.css';
import { Sidebar } from './Sidebar';
import { FilePreview } from './FilePreview';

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
        weight: 80,
        children: [
          {
            type: 'tab',
            name: 'Editor',
            component: 'editor',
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
        return <Sidebar />;
      case 'editor':
        return <FilePreview />;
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
