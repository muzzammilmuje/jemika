# ZeeVault Architecture (Sprints 1–20)

## 1. Vision

ZeeVault is designed as a highly robust, extensible, and secure local application. Its architecture is driven by the following core tenets:

*   **Local-first:** Data lives on the user's device first. There is no hard dependency on external servers for core functionality, ensuring speed and data ownership.
*   **Offline-first:** The application is fully functional without an internet connection, synchronizing only when explicitly configured or when network access is restored.
*   **Plugin-first:** Almost all features beyond the absolute core kernel are designed to be, or act like, plugins. This encourages a modular ecosystem where the community can extend the platform natively.
*   **Registry-driven:** Components do not have direct dependencies on one another. Instead, they register their capabilities (commands, UI elements, settings) with central registries, promoting loose coupling.
*   **Strong typing:** The codebase leverages TypeScript to enforce strict API contracts across core systems and plugin boundaries, eliminating entire classes of runtime errors.
*   **Separation of concerns:** UI, business logic, data access, and plugin isolation are strictly delineated to prevent "spaghetti code" and make the system easier to test and reason about.

---

## 2. Core Architecture

ZeeVault follows a strict layered architecture to ensure unidirectional data flow and clean dependency boundaries. 

```mermaid
flowchart TD
    App[Application Shell]
    Core[Core Kernel]
    Reg[Registries]
    Svc[Services]
    Store[Storage / File System]
    
    App --> Core
    Core --> Reg
    Reg --> Svc
    Svc --> Store
```

1.  **Application Shell:** The outermost layer handling initialization, window management, and presenting the UI composed from registries.
2.  **Core Kernel:** Bootstraps the application, loads built-in modules, and initializes the Plugin Manager.
3.  **Registries:** The connective tissue of the application. They hold the state of available commands, views, and integrations.
4.  **Services:** Heavy-lifting components for specific domains (Search, Indexing, Parsing).
5.  **Storage:** The foundational layer interacting with the local file system and vault data structures.

---

## 3. Registry System

The registry system is the backbone of ZeeVault's extensibility. Instead of hardcoding UI or logic, modules contribute to these registries.

### CommandRegistry
*   **Responsibility:** Maintains a list of executable actions (commands) provided by the core or plugins.
*   **Lifecycle:** Commands are registered on plugin activation and automatically disposed of on deactivation.
*   **Relationships:** Feeds the Command Palette and shortcut managers.
*   **Extension Points:** Plugins can register new commands with custom identifiers and callback functions.

### SidebarRegistry
*   **Responsibility:** Manages the icons, panels, and views available in the application's sidebar.
*   **Lifecycle:** Items are registered dynamically and track the lifecycle of their providing plugin.
*   **Relationships:** Directly read by the Application Shell to render the UI.
*   **Extension Points:** Plugins can contribute custom React components to be rendered inside a sidebar panel.

### SettingsRegistry
*   **Responsibility:** Defines the schema and manages the state of user configurations.
*   **Lifecycle:** Persists across sessions. Plugins define their required settings schemas upon load.
*   **Relationships:** Interacts with the Storage layer to persist configurations.
*   **Extension Points:** Plugins can define structured settings configurations that automatically render in the central settings UI.

### PluginRegistry
*   **Responsibility:** Tracks installed, active, and disabled plugins and their metadata.
*   **Lifecycle:** Loads metadata from disk on startup and manages state transitions (activate/deactivate).
*   **Relationships:** Integrates closely with the PluginManager and EventBus.
*   **Extension Points:** N/A (Internal registry for managing extensibility).

### FileViewerRegistry
*   **Responsibility:** Maps file extensions and mime-types to specific viewer components.
*   **Lifecycle:** Viewers are registered dynamically by plugins or core modules.
*   **Relationships:** Called upon by the main workspace when a user opens a specific file type.
*   **Extension Points:** Plugins can register custom React components to render specific proprietary or standard file formats (e.g., Markdown, PDFs, 3D models).

### EventBus
*   **Responsibility:** A central pub/sub mechanism for asynchronous communication between decoupled components.
*   **Lifecycle:** Exists globally for the life of the application.
*   **Relationships:** Used by all layers to emit lifecycle events, file changes, or UI updates without direct coupling.
*   **Extension Points:** Plugins can listen to system events or emit custom events for other plugins to consume.

---

## 4. Plugin SDK

The Plugin SDK is the bridge between third-party logic and ZeeVault's core.

*   **PluginContext:** An isolated sandbox provided to every active plugin. It contains scoped references to registries, services, and the file system.
*   **PluginAPI:** The strictly typed interface exposed to plugin authors, defining exactly what plugins can read, write, and execute.
*   **PluginManager:** The core service responsible for discovering, sandboxing, loading, and unloading plugins safely.
*   **Lifecycle:** `onActivate()` and `onDeactivate()`. Plugins must gracefully handle startup and teardown.
*   **Disposables:** The system forces plugins to register any event listeners, UI contributions, or timers as `Disposables`. When a plugin is deactivated, the manager automatically cleans up all associated disposables, preventing memory leaks.
*   **Permissions:** A granular permission system (e.g., file system access, network access) that the user must grant before a plugin executes.
*   **Storage:** Scoped key-value and file storage isolated to the specific plugin, preventing cross-plugin data contamination.
*   **Logging:** A standardized logging interface that feeds into the central application logs with proper attribution to the emitting plugin.

---

## 5. File System

ZeeVault operates on standard local file systems with a deterministic layout.

### Vault Layout
```text
/MyVault/
  ├── .zeevault/            # Core vault configuration and metadata
  │   ├── settings.json     # Workspace-specific settings
  │   └── index.db          # Local SQLite/IndexedDB search indexes
  ├── Documents/            # User-managed files and folders
  ├── Assets/               # Media and attachments
  └── _Inbox/               # Default landing zone for new captures
```

### Plugin Layout
```text
/plugins/
  ├── com.example.plugin/
  │   ├── manifest.json     # Plugin metadata, permissions, and entry points
  │   ├── main.js           # Compiled plugin logic
  │   └── styles.css        # Plugin-specific stylesheets
```

### Storage Layout
*   User files remain untouched in standard formats (Markdown, PDF, etc.).
*   Application state and configurations are stored in human-readable JSON.
*   High-performance indexes are stored in local databases (SQLite/IndexedDB).

---

## 6. Services

Services handle complex, asynchronous domain logic.

*   **Search Service:** Provides full-text and metadata search capabilities across the vault. Includes fuzzy matching and weighted relevance.
*   **Indexing Service:** A background worker that watches the file system for changes, parses content (Markdown, YAML frontmatter), and updates the Search Service databases.
*   **PDFService:** Dedicated service for extracting text, rendering pages, and handling annotations within PDF documents.
*   **PluginManager Service:** Handles the downloading, updating, signature verification, and lifecycle management of plugins.
*   **Export Service:** Provides generic interfaces for transforming vault data (e.g., Markdown to HTML/PDF) and writing it out to the file system.

---

## 7. UI Composition

ZeeVault eschews hardcoded application layouts in favor of **Registry-driven UI Composition**.

Instead of a monolithic `Sidebar.tsx` component that imports every tool, the shell renders a `RegistryConsumer`. When the application boots:
1. The Core registers basic elements (File Explorer, Settings).
2. Plugins activate and push their components into the `SidebarRegistry`.
3. The React application iterates over the registry and dynamically renders the contributed UI components in the designated slots.

This means the core application does not know what is in the sidebar; it only knows how to render items provided by the registry.

---

## 8. Design Principles

*   **Single Source of Truth:** Data is never duplicated in memory unnecessarily. The file system is the ultimate source of truth; indexes are merely projections of that data.
*   **Registry-driven Architecture:** Decoupling producers of capabilities from the consumers of those capabilities.
*   **Composition over hardcoding:** Building complex UI and behavior by composing smaller, registered fragments.
*   **Automatic cleanup (Disposables):** Using the disposable pattern to guarantee that deactivated plugins leave no trace in memory or the UI.
*   **Extensibility:** Designing the application as if the core team is building third-party plugins. "Eat your own dogfood."
*   **Dependency boundaries:** Strict ESLint and TypeScript boundary rules preventing the UI layer from importing the Storage layer directly, forcing routing through Services.

---

## 9. Completed Milestones (Sprints 1–20)

*   **S01-S05 (Foundation):** Established the local-first storage engine, basic file system watching, and the initial React/Electron (or Tauri) application shell.
*   **S06-S10 (Architecture & UI):** Implemented the Registry-driven architecture (Command, Sidebar). Transitioned from hardcoded layouts to dynamic UI composition.
*   **S11-S15 (Extensibility):** Designed and delivered the Plugin SDK, PluginContext, and the Disposables system. Introduced the first internal plugins (Search, File Explorer).
*   **S16-S20 (Robustness & Services):** Finalized the EventBus, added the FileViewerRegistry, and built out heavy services like the Indexing Service and PDF parsing capabilities. Stabilized the public API for the upcoming beta release.

---

## 10. Future Extension Points

The architecture explicitly anticipates the following extensions in future sprints:

*   **AI Integration:** Services for local LLM inference, embedding generation, and semantic search plugins.
*   **Plugin Marketplace:** A decentralized or centralized registry to browse, install, and update plugins securely.
*   **Advanced File Viewers:** Hooking in complex renderers for CAD, specialized data formats, or rich media.
*   **BIM (Building Information Modeling):** Specific architectural capabilities leveraging the FileViewerRegistry for 3D model parsing and metadata extraction.
*   **Export Engine:** A robust pipeline for compiling vault nodes into static websites, ePubs, or advanced PDF formats.

---

## 11. Known Limitations

The following items were intentionally deferred beyond Sprint 20 to maintain focus on the core architecture:

*   **Real-time Collaboration:** The current architecture is strictly local-first. Conflict resolution (CRDTs) and network synchronization layers are not yet implemented.
*   **Mobile Clients:** The current architectural focus has been on the desktop environment; mobile-specific UI abstractions and native filesystem bridging are deferred.
*   **End-to-End Encryption (E2EE) Sync:** While local files can be encrypted by the OS, application-layer E2EE for cross-device syncing is pending the implementation of the sync engine.
