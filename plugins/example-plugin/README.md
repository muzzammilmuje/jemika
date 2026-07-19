# Example Plugin

This is a built-in plugin template for ZeeVault developers. 
It demonstrates the basic structure required to build and run a plugin within ZeeVault's extension framework.

## Structure

- `manifest.json`: Defines plugin metadata (ID, Name, Version, Permissions, etc.)
- `main.js`: The entry point for the plugin. Must export a default class implementing the `ZeePlugin` interface.
- `README.md`: Documentation for the plugin.

## How to use

1. Copy this folder into your active Vault's `.mujeos/plugins/` directory.
2. Enable the plugin in ZeeVault `Settings -> Plugins`.
3. Optionally, enable `Developer Mode` in `Settings -> General -> Advanced` to view lifecycle logs and debug information.

## API Reference

The plugin API allows you to interact with ZeeVault safely. You can access the API inside the `onLoad(api)` lifecycle hook.

```javascript
api.commands.register("my-command", () => {
    // Action
});
```
