# ZeeVault Architecture (Baseline S01–S20)

## 1. Vision

ZeeVault is engineered as a robust, extensible, local-first application. The architectural vision rests on six core pillars:

- **Local-first**: The user's device is the primary source of truth. The application requires no cloud dependency for its core feature set.
- **Offline-first**: All capabilities are built to function seamlessly without network access.
- **Plugin-first**: Extensibility is a first-class citizen. Most features are implemented as plugins to ensure a minimal, highly stable core.
- **Registry-driven**: System components are highly decoupled. UI and logic are dynamically composed by registering capabilities into centralized registries rather than hardcoded dependencies.
- **Strong typing**: TypeScript enforces strict API contracts across core layers and plugin boundaries, providing compile-time safety and self-documenting code.
- **Separation of concerns**: Strict boundaries exist between the UI rendering layer, business logic (Services), and data access (Storage).

---

## 2. Core Architecture

ZeeVault employs a strict layered architecture to maintain unidirectional data flow and prevent cyclical dependencies.

```mermaid
architecture-beta
    group App(Application)
    group Core(Core Domain)
    group Inf(Infrastructure)

    service Shell(Application Shell) in App
    service Boot(Core Kernel) in Core
    service Reg(Registries) in Core
    service Svc(Services) in Core
    service Store(Storage Engine) in Inf
    service FS(File System) in Inf

    Shell:R --> L:Boot
    Boot:R --> L:Reg
    Reg:R --> L:Svc
    Svc:R --> L:Store
    Store:R --> L:FS
```
*(Diagram illustrating the strict top-down dependency flow)*

---

## 3. Registry System

The registry system replaces hardcoded logic with a composition model.

```mermaid
flowchart LR
    subgraph Providers
        CoreModules[Core Modules]
        Plugins[Plugins]
    end

    subgraph Registries
        Cmd[CommandRegistry]
        SB[SidebarRegistry]
        Set[SettingsRegistry]
        Plug[PluginRegistry]
        FV[FileViewerRegistry]
        Bus[EventBus]
    end

    subgraph Consumers
        UI[UI Shell]
        Services[Core Services]
    end

    Providers -->|Registers Capability| Registries
    Registries -->|Dynamically Renders/Executes| Consumers
```

### CommandRegistry
- **Responsibility**: Maintains a dictionary of all executable actions.
- **Lifecycle**: Commands are injected on plugin activation and purged on deactivation.
- **Relationships**: Consumed by the Command Palette, keyboard shortcut manager, and contextual menus.
- **Extension Points**: Plugins register commands with a unique ID, execution callback, and optional hotkey binding.

### SidebarRegistry
- **Responsibility**: Manages the available views and panels in the application sidebar.
- **Lifecycle**: Follows the lifecycle of the providing module/plugin.
- **Relationships**: The UI Shell iterates over this registry to render navigation tabs and their active content.
- **Extension Points**: Plugins inject React components to be rendered within the sidebar context.

### SettingsRegistry
- **Responsibility**: Defines configuration schemas and manages user preferences.
- **Lifecycle**: Persistent across sessions. Schemas are registered at runtime.
- **Relationships**: Interfaces with the Storage layer to persist configurations.
- **Extension Points**: Plugins define JSON schemas for their settings, which are dynamically rendered by the global Settings UI.

### PluginRegistry
- **Responsibility**: Maintains the state (installed, active, disabled, error) and metadata of all plugins.
- **Lifecycle**: Loaded from disk at startup; state transitions are managed by the PluginManager.
- **Relationships**: The source of truth for the PluginManager.
- **Extension Points**: None (Internal registry).

### FileViewerRegistry
- **Responsibility**: Maps file extensions and MIME types to specific rendering components.
- **Lifecycle**: Viewers are registered dynamically at startup or plugin activation.
- **Relationships**: Interrogated by the Workspace module whenever a user opens a file.
- **Extension Points**: Plugins register custom React renderers for specific formats (e.g., Markdown, PDFs, Canvas).

### EventBus
- **Responsibility**: Centralized pub/sub mechanism for cross-module communication.
- **Lifecycle**: Global singleton, active for the duration of the application.
- **Relationships**: Connects decoupled components (e.g., File System changes alerting the UI).
- **Extension Points**: Plugins can subscribe to system events or emit custom events.

---

## 4. Plugin SDK

The Plugin SDK enforces safe, memory-leak-free extensibility.

```mermaid
classDiagram
    class PluginContext {
        +PluginAPI api
        +string pluginId
        +register(Disposable d)
    }
    class PluginAPI {
        +CommandRegistry commands
        +SidebarRegistry sidebar
        +EventBus events
        +StorageAPI storage
    }
    class Disposable {
        <<interface>>
        +dispose()
    }
    PluginContext --> PluginAPI
    PluginContext "1" *-- "many" Disposable : manages
```

- **PluginContext**: The isolated sandbox provided to each plugin.
- **PluginAPI**: The typed contract defining what a plugin can access.
- **PluginManager**: Discovers, loads, sandboxes, and unloads plugins.
- **Lifecycle**: Handled via `onActivate(context)` and `onDeactivate()`.
- **Disposables**: All registered UI, commands, and listeners must be wrapped as Disposables. The PluginManager automatically calls `dispose()` on deactivation to prevent memory leaks.
- **Permissions**: Granular capability requirements (e.g., network, filesystem) defined in the plugin manifest.
- **Storage**: Scoped storage APIs isolating plugin data from the core vault.
- **Logging**: Attributed logging interface feeding into the central diagnostic stream.

---

## 5. File System

The local file system acts as the ultimate source of truth.

```mermaid
graph TD
    Root[/Vault Root/]
    Conf[/.zeevault/]
    Plug[/plugins/]
    Doc[/Documents/]
    In[/_Inbox/]
    
    Root --> Conf
    Root --> Plug
    Root --> Doc
    Root --> In
    
    Conf --> DB[(index.db)]
    Conf --> Set[settings.json]
    
    Plug --> P1[com.example.plugin/]
    P1 --> Man[manifest.json]
    P1 --> Main[main.js]
```

- **Vault layout**: Strict separation between user documents (`/Documents/`, `/_Inbox/`) and application state (`/.zeevault/`).
- **Plugin layout**: Self-contained plugin directories containing metadata, bundled code, and assets.
- **Storage layout**: Application state uses readable JSON. Search and metadata indexes utilize high-performance local SQLite/IndexedDB structures.

---

## 6. Services

Heavy, asynchronous logic is encapsulated in Services.

- **Search**: Full-text search engine (FTS5) providing weighted relevance and fuzzy matching across the vault.
- **Indexing**: Background worker that monitors the file system, parses Markdown/YAML, and updates the Search database.
- **PDFService**: Manages PDF parsing, text extraction, and rendering for the viewer.
- **PluginManager**: Handles signature verification, lifecycle orchestration, and dependency resolution for plugins.
- **Export**: Interfaces for compiling vault data into static formats.

---

## 7. UI Composition

The UI is composed at runtime, not hardcoded.

```mermaid
sequenceDiagram
    participant App as Application Shell
    participant Reg as SidebarRegistry
    participant Plug as Plugin A
    
    Plug->>Reg: Register <MyPanel />
    App->>Reg: getSidebarItems()
    Reg-->>App: [<MyPanel />, ...]
    App->>App: Render dynamic UI
```

The application shell does not import UI components directly from feature modules. It asks the Registries for available components and renders them in designated slots.

---

## 8. Design Principles

- **Single Source of Truth**: The file system dictates state. Indexes can be destroyed and rebuilt entirely from the file system.
- **Registry-driven Architecture**: Dependency injection via registries replaces static imports.
- **Composition over hardcoding**: Complex views are built by assembling smaller, registered UI fragments.
- **Automatic cleanup**: The Disposable pattern guarantees safe memory management during plugin unloading.
- **Extensibility**: "Eat your own dogfood." Core features are built using the exact same Plugin SDK provided to third parties.
- **Dependency boundaries**: Enforced boundaries (via linters) prevent the UI layer from directly interacting with the File System layer.

---

## 9. Completed Milestones (Sprints 1–20)

| Sprint Range | Focus Area | Key Architectural Deliverables |
| :--- | :--- | :--- |
| **S01–S05** | **Foundation** | Established the local-first storage engine, file system watcher, and the initial React application shell. |
| **S06–S10** | **Decoupling** | Introduced the Registry System (Command, Sidebar). Transitioned from hardcoded layouts to dynamic UI composition. FTS5 Search implemented. |
| **S11–S15** | **Extensibility** | Delivered the Plugin SDK, PluginContext, and the Disposables pattern. Re-architected core features into internal plugins. |
| **S16–S20** | **Services & Stability** | Finalized the EventBus and FileViewerRegistry. Introduced background Indexing and PDF services. Stabilized the API contracts. |

---

## 10. Future Extension Points

Designed integration vectors for post-S20 development:

- **AI**: Integration endpoints for local LLMs, embeddings, and semantic search.
- **Marketplace**: Infrastructure for a decentralized plugin distribution network.
- **File Viewers**: Deep integration slots for BIM (Building Information Modeling), CAD, and complex canvas renderers.
- **Export Engine**: Pipeline extensions for ePub, advanced PDF, and static site generation.

---

## 11. Known Limitations

Features intentionally deferred to maintain architectural focus:

- **Real-time Collaboration**: CRDTs and network sync layers are omitted.
- **Mobile Clients**: Architecture is currently optimized for desktop environments (Electron/Tauri).
- **E2EE Sync**: Application-layer end-to-end encryption for syncing is pending a dedicated sync engine.
