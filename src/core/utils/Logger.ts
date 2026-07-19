export enum LogLevel {
    DEBUG = 0,
    INFO = 1,
    WARN = 2,
    ERROR = 3
}

interface LogEntry {
    level: LogLevel;
    timestamp: number;
    module: string;
    message: string;
    data?: any;
}

export class Logger {
    private static level: LogLevel = LogLevel.INFO;
    private static maxEntries = 1000;
    private static logs: LogEntry[] = [];

    static setLevel(level: LogLevel) {
        this.level = level;
    }

    static debug(module: string, message: string, data?: any) {
        if (this.level <= LogLevel.DEBUG) this.log(LogLevel.DEBUG, module, message, data);
    }

    static info(module: string, message: string, data?: any) {
        if (this.level <= LogLevel.INFO) this.log(LogLevel.INFO, module, message, data);
    }

    static warn(module: string, message: string, data?: any) {
        if (this.level <= LogLevel.WARN) this.log(LogLevel.WARN, module, message, data);
    }

    static error(module: string, message: string, data?: any) {
        if (this.level <= LogLevel.ERROR) this.log(LogLevel.ERROR, module, message, data);
    }

    private static log(level: LogLevel, module: string, message: string, data?: any) {
        const entry: LogEntry = {
            level,
            timestamp: Date.now(),
            module,
            message,
            data
        };
        
        this.logs.push(entry);
        if (this.logs.length > this.maxEntries) {
            this.logs.shift();
        }

        const formatted = `[${new Date(entry.timestamp).toISOString()}] [${LogLevel[level]}] [${module}] ${message}`;
        switch (level) {
            case LogLevel.DEBUG: console.debug(formatted, data !== undefined ? data : ''); break;
            case LogLevel.INFO: console.info(formatted, data !== undefined ? data : ''); break;
            case LogLevel.WARN: console.warn(formatted, data !== undefined ? data : ''); break;
            case LogLevel.ERROR: console.error(formatted, data !== undefined ? data : ''); break;
        }
    }
    
    static getLogs() {
        return [...this.logs];
    }
}
