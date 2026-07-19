# Plugin Lifecycle

ZeeVault plugins manage their behavior through a defined lifecycle.

## Execution Order

1. **onLoad(api)**
   - Called immediately when the JS module is evaluated.
   - Use this to initialize state, register commands, and subscribe to events.
   - You receive the `PluginAPI` object here.

2. **onEnable()**
   - Called right after `onLoad`, or when the user manually enables the plugin from Settings.
   - Use this to mount UI elements or start background tasks.

3. **onDisable()**
   - Called when the user disables the plugin.
   - Use this to unmount UI, clear intervals, and stop tasks.

4. **onUnload()**
   - Called when the plugin is removed, updated, or reloaded.
   - Completely clean up memory, states, and global references.

## Robust State Preservation
If a plugin crashes during `onLoad` or `onEnable`, ZeeVault safely catches the error and marks the plugin as `ERROR` without crashing the app.

During a Developer Reload, the sequence is: `Disable -> onDisable -> onUnload -> module unloads -> load new source -> onLoad -> onEnable`.
