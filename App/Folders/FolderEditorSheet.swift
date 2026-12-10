import SwiftUI
import SwiftData

struct FolderEditorSheet: View {
    enum Mode {
        case create(parent: Folder?)
        case edit(Folder)
    }
    let mode: Mode

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var iconName = "folder.fill"
    @State private var colorHex = Theme.palette[1]

    private var isEditing: Bool { if case .edit = mode { return true } else { return false } }

    var body: some View {
        NavigationStack {
            Form {
                Section("Name") {
                    TextField("Folder name", text: $name)
                }
                Section("Color") { ColorSwatchRow(selection: $colorHex) }
                Section("Icon") {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 48))], spacing: 12) {
                        ForEach(Theme.folderIcons, id: \.self) { icon in
                            Button { iconName = icon } label: {
                                Image(systemName: icon)
                                    .font(.title3)
                                    .frame(width: 44, height: 44)
                                    .foregroundStyle(iconName == icon ? Color.white : Color(hex: colorHex))
                                    .background(iconName == icon ? Color(hex: colorHex) : Color(hex: colorHex).opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }.buttonStyle(.plain)
                        }
                    }
                }
            }
            .navigationTitle(isEditing ? "Edit Folder" : "New Folder")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isEditing ? "Save" : "Create") { commit() }
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear(perform: load)
        }
        .presentationDetents([.medium, .large])
    }

    private func load() {
        if case .edit(let folder) = mode {
            name = folder.name; iconName = folder.iconName; colorHex = folder.colorHex
        }
    }

    private func commit() {
        switch mode {
        case .create(let parent):
            LibraryService.createFolder(name: name, parent: parent, iconName: iconName, colorHex: colorHex, in: context)
        case .edit(let folder):
            folder.name = name.trimmingCharacters(in: .whitespacesAndNewlines)
            folder.iconName = iconName
            folder.colorHex = colorHex
            folder.modifiedAt = Date()
            LibraryService.save(context)
        }
        dismiss()
    }
}

struct ColorSwatchRow: View {
    @Binding var selection: String

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 40))], spacing: 12) {
            ForEach(Theme.palette, id: \.self) { hex in
                Button { selection = hex } label: {
                    Circle().fill(Color(hex: hex))
                        .frame(width: 34, height: 34)
                        .overlay { if selection == hex { Image(systemName: "checkmark").font(.caption.bold()).foregroundStyle(.white) } }
                }.buttonStyle(.plain)
            }
            ColorPicker("", selection: Binding(get: { Color(hex: selection) }, set: { selection = $0.hexString }), supportsOpacity: false)
                .labelsHidden()
        }
    }
}
