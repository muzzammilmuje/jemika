import { commandRegistry } from "./CommandRegistry";
import { registerDefaultCommands } from "./commands";

export class CommandService {
    static initialize() {
        registerDefaultCommands();
    }
}
