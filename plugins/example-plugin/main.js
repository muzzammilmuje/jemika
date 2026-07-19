export default class ExamplePlugin {
    async onLoad(api) {
        console.log("[ExamplePlugin] Loading plugin...");
        
        // Example: Register a command
        api.commands.register(
            "hello-plugin",
            () => {
                console.log("Hello from ZeeVault Plugin!");
                alert("Hello from ZeeVault Plugin!");
            }
        );
        
        console.log("[ExamplePlugin] Plugin loaded.");
    }

    async onEnable() {
        console.log("[ExamplePlugin] Plugin enabled and active.");
    }

    async onDisable() {
        console.log("[ExamplePlugin] Plugin disabled.");
    }

    async onUnload() {
        console.log("[ExamplePlugin] Plugin unloaded and cleaned up.");
    }
}
