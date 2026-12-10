import SwiftUI
import SwiftData
import PhotosUI
import NotebookLogic

struct NotebookEditorSheet: View {
    enum Mode {
        case create(folder: Folder?)
        case edit(Notebook)
    }
    let mode: Mode

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @AppStorage(PrefKey.defaultTemplate) private var defaultTemplateRaw = PageTemplateKind.lined.rawValue

    @State private var title = ""
    @State private var colorHex = Theme.palette[0]
    @State private var imageData: Data?
    @State private var template: PageTemplateKind = .lined
    @State private var photoItem: PhotosPickerItem?

    private var isEditing: Bool { if case .edit = mode { return true } else { return false } }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        Spacer()
                        NotebookCoverView(title: title.isEmpty ? "Untitled" : title, colorHex: colorHex, imageData: imageData)
                            .frame(width: 150)
                        Spacer()
                    }
                    .padding(.vertical, 8)
                    .listRowBackground(Color.clear)
                }
                Section("Title") { TextField("Notebook title", text: $title) }
                Section("Cover Color") { ColorSwatchRow(selection: $colorHex) }
                Section("Cover Image") {
                    PhotosPicker(selection: $photoItem, matching: .images) {
                        Label(imageData == nil ? "Choose Image…" : "Change Image…", systemImage: "photo")
                    }
                    if imageData != nil {
                        Button("Remove Image", role: .destructive) { imageData = nil; photoItem = nil }
                    }
                }
                if !isEditing {
                    Section("First Page Paper") {
                        Picker("Template", selection: $template) {
                            ForEach(PageTemplateKind.allCases) { Label($0.label, systemImage: $0.symbolName).tag($0) }
                        }
                    }
                }
            }
            .navigationTitle(isEditing ? "Edit Notebook" : "New Notebook")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isEditing ? "Save" : "Create") { commit() }
                        .disabled(title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear(perform: load)
            .onChange(of: photoItem) { _, item in
                guard let item else { return }
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self) {
                        imageData = Self.downscaledJPEG(data, maxDimension: 900)
                    }
                }
            }
        }
        .presentationDetents([.large])
    }

    private func load() {
        switch mode {
        case .create:
            template = PageTemplateKind(rawValue: defaultTemplateRaw) ?? .lined
        case .edit(let nb):
            title = nb.title; colorHex = nb.coverColorHex; imageData = nb.coverImageData
        }
    }

    private func commit() {
        switch mode {
        case .create(let folder):
            LibraryService.createNotebook(title: title, coverColorHex: colorHex, coverImageData: imageData, template: template, folder: folder, in: context)
        case .edit(let nb):
            nb.title = UniqueName.cleaned(title, fallback: nb.title)
            nb.coverColorHex = colorHex
            nb.coverImageData = imageData
            nb.touch()
            LibraryService.save(context)
        }
        dismiss()
    }

    /// Keeps covers small so the library stays light on a 4 GB device.
    static func downscaledJPEG(_ data: Data, maxDimension: CGFloat) -> Data? {
        guard let image = UIImage(data: data) else { return nil }
        let longest = max(image.size.width, image.size.height)
        let scale = min(1, maxDimension / longest)
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let renderer = UIGraphicsImageRenderer(size: size)
        let resized = renderer.image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
        return resized.jpegData(compressionQuality: 0.8)
    }
}
