import SwiftUI

// MARK: - Surfaces

extension Color {
    /// App background (soft neutral in light, near-black in dark).
    static let appBackground = Color(.systemGroupedBackground)
    /// Elevated card surface.
    static let cardSurface = Color(.secondarySystemGroupedBackground)
    static let hairline = Color(.separator).opacity(0.5)
}

struct CardStyle: ViewModifier {
    var corner: CGFloat = 18
    var padding: CGFloat = 0
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(Color.cardSurface, in: RoundedRectangle(cornerRadius: corner, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: corner, style: .continuous).strokeBorder(Color.hairline, lineWidth: 0.5))
            .shadow(color: .black.opacity(scheme == .dark ? 0.35 : 0.06), radius: 10, y: 4)
    }
}

extension View {
    func cardStyle(corner: CGFloat = 18, padding: CGFloat = 0) -> some View {
        modifier(CardStyle(corner: corner, padding: padding))
    }

    func screenBackground() -> some View {
        background(Color.appBackground.ignoresSafeArea())
    }
}

// MARK: - Buttons

struct PressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .opacity(configuration.isPressed ? 0.9 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.8), value: configuration.isPressed)
    }
}

struct PillButtonStyle: ButtonStyle {
    var prominent = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .padding(.horizontal, 16).padding(.vertical, 9)
            .foregroundStyle(prominent ? Color.white : Color.accentColor)
            .background(prominent ? Color.accentColor : Color.accentColor.opacity(0.12), in: Capsule())
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.8), value: configuration.isPressed)
    }
}

/// Small round icon button used in custom toolbars.
struct IconButton: View {
    let systemName: String
    var label: String
    var isOn: Bool = false
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 17, weight: .medium))
                .frame(width: 40, height: 40)
                .foregroundStyle(isOn ? Color.white : Color.primary)
                .background(isOn ? Color.accentColor : Color.clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .accessibilityLabel(label)
    }
}

// MARK: - Typography

extension Font {
    static let sectionTitle = Font.system(.title3, design: .default).weight(.semibold)
    static let cardTitle = Font.system(.subheadline, design: .default).weight(.semibold)
    static let cardCaption = Font.system(.caption, design: .default)
}

struct SectionHeader: View {
    let title: String
    var trailing: String? = nil
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title).font(.sectionTitle)
            Spacer()
            if let trailing { Text(trailing).font(.footnote).foregroundStyle(.secondary) }
        }
    }
}

// MARK: - Empty state

/// Illustration built from layered "paper sheets" + a symbol. No image assets needed.
struct EmptyStateView: View {
    let symbol: String
    let title: String
    let message: String
    var actionTitle: String? = nil
    var action: (() -> Void)? = nil

    var body: some View {
        VStack(spacing: 22) {
            ZStack {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(Color.cardSurface).frame(width: 110, height: 140)
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Color.hairline, lineWidth: 0.5))
                    .rotationEffect(.degrees(-9)).offset(x: -26, y: 6).opacity(0.7)
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(Color.cardSurface).frame(width: 110, height: 140)
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Color.hairline, lineWidth: 0.5))
                    .rotationEffect(.degrees(7)).offset(x: 26, y: 2).opacity(0.85)
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(Color.cardSurface).frame(width: 118, height: 150)
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Color.hairline, lineWidth: 0.5))
                    .shadow(color: .black.opacity(0.08), radius: 12, y: 6)
                    .overlay(Image(systemName: symbol).font(.system(size: 38, weight: .light)).foregroundStyle(Color.accentColor))
            }
            .frame(height: 170)
            VStack(spacing: 6) {
                Text(title).font(.title3.weight(.semibold))
                Text(message).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center).frame(maxWidth: 380)
            }
            if let actionTitle, let action {
                Button(actionTitle, action: action).buttonStyle(PillButtonStyle(prominent: true))
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 40)
    }
}

let tileColumns = [GridItem(.adaptive(minimum: 168, maximum: 230), spacing: 22, alignment: .top)]
