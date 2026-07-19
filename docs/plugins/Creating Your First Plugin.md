# Creating Your First Plugin

Welcome to ZeeVault Plugin Development!

## Overview
ZeeVault plugins are built using JavaScript (ES Modules). A plugin consists of two main parts:
1. `manifest.json`: Configuration and metadata
2. `main.js`: Your plugin logic

## Setup

Start by copying the `example-plugin` from `MujeOS/plugins/example-plugin` into your vault's plugin directory:
`<vault>/.mujeos/plugins/my-first-plugin/`

### 1. Configure the Manifest
Edit `manifest.json`:

```json
{
    "id": "com.yourname.myfirstplugin",
    "name": "My First Plugin",
    "version": "1.0.0",
    "main": "main.js",
    "permissions": ["ui.modify"]
}
```

### 2. Write the Logic
Edit `main.js`:

```javascript
export default class MyFirstPlugin {
    async onLoad(api) {
        console.log("Plugin loaded!");
    }
}
```

## Testing your Plugin
Enable Developer Mode in **Settings -> Advanced -> Developer Mode** to see debugging output and access the Reload button while developing.
