import { PluginLogger as IPluginLogger } from "./PluginTypes";

export class PluginLogger implements IPluginLogger {
    constructor(private pluginName: string) {}

    private format(message: string, ...args: any[]): string {
        const strArgs = args.length > 0 ? " " + args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(" ") : "";
        return `[${this.pluginName}] ${message}${strArgs}`;
    }

    public info(message: string, ...args: any[]): void {
        const formatted = this.format(message, ...args);
        console.log(formatted);
        // pluginManager.logPluginEvent is handled inside PluginManager, but we can also route runtime logs there.
        // To avoid circular dependency issues, we'll let PluginManager handle its own install/enable logs,
        // and here we just use console.
    }

    public warn(message: string, ...args: any[]): void {
        const formatted = this.format(message, ...args);
        console.warn(formatted);
    }

    public error(message: string, ...args: any[]): void {
        const formatted = this.format(message, ...args);
        console.error(formatted);
    }
}
