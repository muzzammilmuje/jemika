export default {
  onLoad(api) {
    api.commands.register(
      "say-hello",
      () => {
        console.log("Hello from ZeeVault Plugin System 🚀")
      }
    )
  },
  onEnable() {},
  onDisable() {},
  onUnload() {}
}
