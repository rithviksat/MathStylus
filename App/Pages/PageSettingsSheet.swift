import SwiftUI
import SwiftData
import NotebookLogic

/// Paper settings for a page. Only appearance fields are modified; handwriting (`drawingData`) is never touched.
struct PageSettingsSheet: View {
    @Bindable var page: Page
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var presets: [PagePreset] = PresetStore.load()
    @State private var presetName = ""
    @State private var showSavePreset = false

    private var sizePreset: Binding<PageSizePreset?> {
        Binding(
            get: { PageSizePreset.match(width: page.pageWidth, height: page.pageHeight) },
            set: { if let p = $0 { page.pageWidth = p.size.width; page.pageHeight = p.size.height; page.touch() } }
        )
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack { Spacer(); PageBackgroundView(page: page).frame(width: 150); Spacer() }
                        .listRowBackground(Color.clear).padding(.vertical, 6)
                }
                Section("Template") {
                    Picker("Template", selection: Binding(get: { page.template }, set: { changeTemplate($0) })) {
                        ForEach(PageTemplateKind.allCases) { Label($0.label, systemImage: $0.symbolName).tag($0) }
                    }
                    .pickerStyle(.menu)
                    Text("Changing the template keeps everything you’ve written.").font(.footnote).foregroundStyle(.secondary)
                }
                Section("Colors") {
                    ColorPicker("Paper color", selection: Binding(get: { Color(hex: page.backgroundHex) }, set: { page.backgroundHex = $0.hexString; page.touch() }), supportsOpacity: false)
                    ColorPicker("Line / grid color", selection: Binding(get: { Color(hex: page.gridHex) }, set: { page.gridHex = $0.hexString; page.touch() }), supportsOpacity: false)
                }
                Section("Spacing & Size") {
                    VStack(alignment: .leading) {
                        Text("Line / grid spacing: \(Int(page.spacing)) pt")
                        Slider(value: Binding(get: { page.spacing }, set: { page.spacing = $0.rounded(); page.touch() }), in: 8...64, step: 1)
                    }
                    Picker("Page size", selection: sizePreset) {
                        Text("Custom").tag(PageSizePreset?.none)
                        ForEach(PageSizePreset.allCases) { Text($0.label).tag(Optional($0)) }
                    }
                }
                Section("Margins") {
                    marginSlider("Top", value: $page.marginTop)
                    marginSlider("Left", value: $page.marginLeft)
                    marginSlider("Bottom", value: $page.marginBottom)
                    marginSlider("Right", value: $page.marginRight)
                }
                Section("Presets") {
                    ForEach(presets) { preset in
                        Button(preset.name) { preset.apply(to: page) }
                    }
                    .onDelete { offsets in
                        presets.remove(atOffsets: offsets)
                        PresetStore.save(presets)
                    }
                    Button("Save Current Paper as Preset…") { presetName = ""; showSavePreset = true }
                }
                if let notebook = page.notebook, notebook.pages.count > 1 {
                    Section {
                        Button("Apply This Paper to All Pages in Notebook") {
                            for other in notebook.pages where other.id != page.id { other.copyAppearance(from: page) }
                            notebook.touch()
                            LibraryService.save(context)
                        }
                    }
                }
            }
            .navigationTitle("Page Paper")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { LibraryService.save(context); dismiss() } } }
            .alert("Save Preset", isPresented: $showSavePreset) {
                TextField("Preset name", text: $presetName)
                Button("Save") {
                    let name = UniqueName.cleaned(presetName, fallback: "My Paper")
                    presets.append(PagePreset(name: name, from: page))
                    PresetStore.save(presets)
                }
                Button("Cancel", role: .cancel) {}
            }
        }
        .presentationDetents([.large])
    }

    private func marginSlider(_ label: String, value: Binding<Double>) -> some View {
        VStack(alignment: .leading) {
            Text("\(label): \(Int(value.wrappedValue)) pt")
            Slider(value: Binding(get: { value.wrappedValue }, set: { value.wrappedValue = $0.rounded(); page.touch() }), in: 0...120, step: 1)
        }
    }

    private func changeTemplate(_ kind: PageTemplateKind) {
        let usingDefaultSpacing = page.spacing == page.template.defaultSpacing
        page.template = kind
        if usingDefaultSpacing { page.spacing = kind.defaultSpacing }
        page.touch()
    }
}
