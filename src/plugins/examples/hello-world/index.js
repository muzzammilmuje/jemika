export default {
    onLoad: (context) => {
        context.logger.info("Hello World plugin loaded!");
    },
    onEnable: (context) => {
        context.api.commands.register("say-hello", "Say Hello", () => {
            context.api.notifications.show("Hello from ZeeVault Plugin!");
        });
        context.logger.info("Hello World enabled!");
    },
    onDisable: () => {
        console.log("Hello World disabled!");
    },
    onUnload: () => {
        console.log("Hello World unloaded!");
    }
}
