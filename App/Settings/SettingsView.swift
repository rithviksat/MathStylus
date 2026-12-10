import SwiftUI
import NotebookLogic

struct SettingsView: View {
    @AppStorage(PrefKey.appearance) private var appearanceRaw = AppearanceMode.system.rawValue
    @AppStorage(PrefKey.accentHex) private var accentHex = "#3B5BDB"
    @AppStorage(PrefKey.defaultTemplate) private var templateRaw = PageTemplateKind.lined.rawValue
    @AppStorage(PrefKey.sortOption) private var sortRaw = SortOption.modified.rawValue

    var body: some View {
        Form {
            Section("Appearance") {
                Picker("Mode", selection: $appearanceRaw) {
                    ForEach(AppearanceMode.allCases) { Text($0.label).tag($0.rawValue) }
                }
                .pickerStyle(.segmented)
                VStack(alignment: .leading, spacing: 10) {
                    Text("Accent color")
                    ColorSwatchRow(selection: $accentHex)
                }
                .padding(.vertical, 4)
            }
            Section("Notebooks") {
                Picker("Default paper for new notebooks", selection: $templateRaw) {
                    ForEach(PageTemplateKind.allCases) { Label($0.label, systemImage: $0.symbolName).tag($0.rawValue) }
                }
                Picker("Default sort order", selection: $sortRaw) {
                    ForEach(SortOption.allCases, id: \.rawValue) { Text($0.label).tag($0.rawValue) }
                }
            }
            Section("Saving") {
                Label("Changes are saved automatically as you make them.", systemImage: "checkmark.icloud")
                    .foregroundStyle(.secondary)
            }
            Section("Privacy") {
                Label("Everything stays on this iPad. No accounts, servers or internet needed.", systemImage: "lock.shield")
                    .foregroundStyle(.secondary)
            }
        }
        .navigationTitle("Settings")
    }
}
