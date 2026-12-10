import SwiftUI
import NotebookLogic

struct SettingsView: View {
    @AppStorage(PrefKey.appearance) private var appearanceRaw = AppearanceMode.system.rawValue
    @AppStorage(PrefKey.accentHex) private var accentHex = "#3B5BDB"
    @AppStorage(PrefKey.defaultTemplate) private var templateRaw = PageTemplateKind.lined.rawValue
    @AppStorage(PrefKey.sortOption) private var sortRaw = SortOption.modified.rawValue
    @AppStorage(PrefKey.fingerDrawing) private var fingerDrawing = false

    var body: some View {
        Form {
            Section {
                Picker("Mode", selection: $appearanceRaw) {
                    ForEach(AppearanceMode.allCases) { Text($0.label).tag($0.rawValue) }
                }
                .pickerStyle(.segmented)
                VStack(alignment: .leading, spacing: 10) {
                    Text("Accent color").font(.subheadline)
                    ColorSwatchRow(selection: $accentHex)
                }
                .padding(.vertical, 6)
            } header: {
                Label("Appearance", systemImage: "paintpalette")
            }

            Section {
                Toggle(isOn: $fingerDrawing) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Draw with finger")
                        Text("Off (recommended): Apple Pencil writes, fingers scroll and zoom.").font(.footnote).foregroundStyle(.secondary)
                    }
                }
            } header: {
                Label("Writing", systemImage: "pencil.tip")
            }

            Section {
                Picker("Default paper", selection: $templateRaw) {
                    ForEach(PageTemplateKind.allCases) { Label($0.label, systemImage: $0.symbolName).tag($0.rawValue) }
                }
                Picker("Default sort order", selection: $sortRaw) {
                    ForEach(SortOption.allCases, id: \.rawValue) { Text($0.label).tag($0.rawValue) }
                }
            } header: {
                Label("Notebooks", systemImage: "books.vertical")
            }

            Section {
                Label("Changes save automatically as you write.", systemImage: "checkmark.circle")
                Label("Everything stays on this iPad. No account, server or internet needed.", systemImage: "lock.shield")
            } header: {
                Label("Saving & Privacy", systemImage: "hand.raised")
            }
            .foregroundStyle(.secondary)
        }
        .navigationTitle("Settings")
    }
}
