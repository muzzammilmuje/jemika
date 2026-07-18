import React, { useRef } from 'react';
import { Layout, Model, TabNode } from 'flexlayout-react';
import Editor from '@monaco-editor/react';
import 'flexlayout-react/style/dark.css';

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
            name: 'Welcome.md',
            component: 'editor',
          },
        ],
      },
    ],
  },
};

const model = Model.fromJson(json);

function MonacoWrapper() {
  const handleEditorChange = (value: string | undefined) => {
    // In the future, this triggers the debounced save IPC command
    console.log("Content changed (simulating save...)", value?.length);
  };

  return (
    <div className="w-full h-full bg-[#1e1e1e]">
      <Editor
        height="100%"
        defaultLanguage="markdown"
        theme="vs-dark"
        defaultValue="# Welcome to MujeOS&#10;&#10;This is the raw Monaco Markdown editor. Keyboard shortcuts are fully active."
        onChange={handleEditorChange}
        options={{
          wordWrap: 'on',
          minimap: { enabled: false },
          fontSize: 14,
          lineHeight: 1.6,
          padding: { top: 16 },
        }}
      />
    </div>
  );
}

export function PanelFactory() {
  const factory = (node: TabNode) => {
    const component = node.getComponent();
    
    switch (component) {
      case 'sidebar':
        return (
          <div className="w-full h-full bg-neutral-900 border-r border-neutral-800 p-4">
            <h2 className="text-sm font-semibold text-neutral-400 uppercase tracking-wider mb-4">Files</h2>
            <div className="text-neutral-500 text-sm italic">File system index syncing...</div>
          </div>
        );
      case 'editor':
        return <MonacoWrapper />;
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
