export default {
    onLoad: (context) => {},
    onEnable: (context) => {
        context.api.commands.register("count-words", "Count Words in Current Note", async () => {
            context.api.notifications.show("Word counting will be implemented when editor API is available.");
        });
    },
    onDisable: () => {},
    onUnload: () => {}
}
