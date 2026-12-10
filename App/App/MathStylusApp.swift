import SwiftUI
import SwiftData

@main
struct MathStylusApp: App {
    private let container: ModelContainer?
    private let startupError: String?

    @Environment(\.scenePhase) private var scenePhase
    @AppStorage(PrefKey.appearance) private var appearanceRaw = AppearanceMode.system.rawValue
    @AppStorage(PrefKey.accentHex) private var accentHex = "#3B5BDB"

    init() {
        do {
            container = try ModelContainer(for: Folder.self, Notebook.self, Page.self)
            startupError = nil
        } catch {
            container = nil
            startupError = "\(error)"
            AppLog.error("ModelContainer failed: \(error)")
        }
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if let container {
                    RootView()
                        .modelContainer(container)
                        .onChange(of: scenePhase) { _, phase in
                            // Belt and braces on top of SwiftData autosave.
                            if phase != .active { try? container.mainContext.save() }
                        }
                } else {
                    StartupErrorView(message: startupError ?? "Unknown error")
                }
            }
            .tint(Color(hex: accentHex))
            .preferredColorScheme((AppearanceMode(rawValue: appearanceRaw) ?? .system).colorScheme)
        }
    }
}

struct StartupErrorView: View {
    let message: String
    var body: some View {
        ContentUnavailableView {
            Label("Couldn’t open your library", systemImage: "exclamationmark.triangle")
        } description: {
            Text("Your data has not been modified. Close and reopen the app. If this continues, send this message to the developer:\n\n\(message)")
        }
    }
}
