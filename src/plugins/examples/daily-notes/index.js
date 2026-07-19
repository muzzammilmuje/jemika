export default {
    onLoad: (context) => {},
    onEnable: (context) => {
        context.api.commands.register("open-daily-note", "Open Daily Note", async () => {
            const date = new Date().toISOString().split('T')[0];
            const path = `Daily/${date}.md`;
            try {
                await context.api.vault.read(path);
                context.api.notifications.show("Daily note opened: " + path);
            } catch {
                await context.api.vault.write(path, `# Daily Note: ${date}\n\n`);
                context.api.notifications.show("Daily note created: " + path);
            }
        });
    },
    onDisable: () => {},
    onUnload: () => {}
}
