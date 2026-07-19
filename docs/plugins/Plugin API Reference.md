# Plugin API Reference

The `PluginAPI` object is injected into your plugin's `onLoad(api)` method.

## api.commands

- `register(id: string, callback: function)`: Registers a command to the command palette.
- `execute(id: string)`: Executes a previously registered command.

## api.events

- `on(event: string, callback: function)`: Subscribe to system events.
- `emit(event: string, data: any)`: Emit an event to other plugins.

## api.storage

- `read()`: Read the plugin's isolated JSON storage.
- `write(data: object)`: Write data to the plugin's JSON storage.

## api.vault

- `getFile(path: string)`: Retrieves file metadata.
- `readContent(path: string)`: Reads file content (Requires `vault.read`).
- `writeContent(path: string, content: string)`: Writes file content (Requires `vault.write`).

## api.workspace

- `getActiveFile()`: Returns the currently active file in the editor.
- `openFile(path: string)`: Opens a file in the editor.
