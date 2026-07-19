export type CommandCallback = () => void | Promise<void>;

interface RegisteredCommand {
    id: string;
    pluginId: string;
    name: string;
    callback: CommandCallback;
}

export class CommandRegistry {
    private commands: Map<string, RegisteredCommand> = new Map();

    public register(pluginId: string, id: string, name: string, callback: CommandCallback) {
        // Prefix command with pluginId to prevent collisions
        const fullId = `${pluginId}:${id}`;
        this.commands.set(fullId, { id: fullId, pluginId, name, callback });
    }

    public remove(pluginId: string, id: string) {
        const fullId = `${pluginId}:${id}`;
        this.commands.delete(fullId);
    }

    public removeByPlugin(pluginId: string) {
        for (const [key, cmd] of this.commands.entries()) {
            if (cmd.pluginId === pluginId) {
                this.commands.delete(key);
            }
        }
    }

    public execute(id: string) {
        const command = this.commands.get(id);
        if (command) {
            command.callback();
        }
    }

    public getAll(): RegisteredCommand[] {
        return Array.from(this.commands.values());
    }
}

export const commandRegistry = new CommandRegistry();
