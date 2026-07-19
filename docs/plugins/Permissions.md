# Permissions

ZeeVault restricts what a plugin can do by default. You must declare required permissions in your `manifest.json` under the `permissions` array.

## Available Permissions

### UI & Commands
- `ui.modify`: Allows modifying the user interface.
- `commands.register`: Allows registering new commands to the palette.

### Vault Data Access
- `vault.read`: Read access to vault files and notes.
- `vault.write`: Write access to vault files and notes.
- `vault.delete`: Ability to delete vault files.

### Network
- `network.fetch`: Allows fetching data from external URLs.

### Events
- `events.listen`: Allows listening to system events via the Event Bus.
