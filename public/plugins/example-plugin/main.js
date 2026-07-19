export default class ExamplePlugin {
    async onLoad(api) {
        console.log("ExamplePlugin onLoad called");
        this.api = api;
        
        api.commands.register("say-hello", "Say Hello Plugin", async () => {
            console.log("Hello from ZeeVault Plugin System 🚀");
            alert("Hello from ZeeVault Plugin System 🚀");
        });
    }

    async onEnable() {
        console.log("ExamplePlugin onEnable called");
    }

    async onDisable() {
        console.log("ExamplePlugin onDisable called");
    }

    async onUnload() {
        console.log("ExamplePlugin onUnload called");
    }
}
