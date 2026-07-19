export default {
    onLoad: (context) => {},
    onEnable: (context) => {
        context.api.commands.register("open-random", "Open Random Note", async () => {
            context.api.notifications.show("Opening a random note... (Implementation depends on vault file list)");
        });
    },
    onDisable: () => {},
    onUnload: () => {}
}
