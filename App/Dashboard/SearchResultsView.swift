import SwiftUI

/// Phase 1 search: folder names, notebook titles, page titles.
/// (Recognized handwriting / math / study material are added to this index in later phases.)
struct SearchResultsView: View {
    let query: String
    let folders: [Folder]
    let notebooks: [Notebook]
    let pages: [Page]
    @Environment(AppRouter.self) private var router

    private func matches(_ text: String) -> Bool {
        text.range(of: query.trimmingCharacters(in: .whitespaces), options: [.caseInsensitive, .diacriticInsensitive]) != nil
    }

    var body: some View {
        let f = folders.filter { matches($0.name) }
        let n = notebooks.filter { matches($0.title) }
        let p = pages.filter { !$0.title.isEmpty && matches($0.title) && $0.notebook != nil }
        List {
            if !f.isEmpty {
                Section("Folders") {
                    ForEach(f) { folder in
                        NavigationLink(value: folder) { Label(folder.name, systemImage: folder.iconName) }
                    }
                }
            }
            if !n.isEmpty {
                Section("Notebooks") {
                    ForEach(n) { nb in
                        Button { router.openNotebook = nb } label: { Label(nb.title, systemImage: "book.closed") }
                    }
                }
            }
            if !p.isEmpty {
                Section("Pages") {
                    ForEach(p) { page in
                        Button { router.openNotebook = page.notebook } label: {
                            Label("\(page.title) — \(page.notebook?.title ?? "")", systemImage: "doc")
                        }
                    }
                }
            }
            if f.isEmpty && n.isEmpty && p.isEmpty {
                ContentUnavailableView.search(text: query)
            }
        }
    }
}
