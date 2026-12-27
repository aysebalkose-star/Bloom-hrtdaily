import SwiftUI
import WidgetKit

@main
struct NextTreatmentWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NextTreatment", provider: Provider()) { entry in
            NextTreatmentView(entry: entry)
        }
        .configurationDisplayName("Next treatment")
        .description("See what's due next.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let treatments: [NextTreatment]
}

struct Provider: TimelineProvider {
    private static let calendar = Calendar(identifier: .gregorian)
    private static var sample: [NextTreatment] {
        let day = { (n: Int) in
            let d = calendar.dateComponents([.year, .month, .day], from: calendar.date(byAdding: .day, value: n, to: .now)!)
            return String(format: "%04d-%02d-%02d", d.year!, d.month!, d.day!)
        }
        return [NextTreatment(name: "Progesterone capsule", date: day(0), color: [101, 93, 173]),
                NextTreatment(name: "Estradiol patch", date: day(2), color: [0, 108, 171])]
    }

    func placeholder(in context: Context) -> Entry { Entry(date: .now, treatments: Self.sample) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: .now, treatments: context.isPreview ? Self.sample : NextTreatment.load()))
    }

    /// Redrawn at each midnight, so "Tomorrow" becomes "Today". The app also refreshes it when something is logged.
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let list = NextTreatment.load(), today = Self.calendar.startOfDay(for: .now)
        let midnights = (1...7).compactMap { Self.calendar.date(byAdding: .day, value: $0, to: today) }
        completion(Timeline(entries: ([.now] + midnights).map { Entry(date: $0, treatments: list) }, policy: .atEnd))
    }
}

struct NextTreatmentView: View {
    @Environment(\.widgetFamily) private var family
    let entry: Entry

    var body: some View {
        content.modifier(WidgetBackground())
    }

    @ViewBuilder private var content: some View {
        if let first = entry.treatments.first {
            switch family {
            case .accessoryRectangular:
                VStack(alignment: .leading) {
                    Text(name(first)).font(.headline).lineLimit(1).privacySensitive()
                    Text(when(first))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            case .systemMedium:
                VStack(alignment: .leading, spacing: 10) {
                    heading
                    ForEach(entry.treatments.prefix(3), id: \.self) { treatment in
                        HStack(spacing: 8) {
                            dot(treatment)
                            Text(name(treatment)).lineLimit(1).privacySensitive()
                            Spacer()
                            Text(when(treatment)).fontWeight(.semibold)
                        }
                        .font(.subheadline)
                    }
                    Spacer(minLength: 0)
                }
            default:
                VStack(alignment: .leading, spacing: 6) {
                    heading
                    Spacer(minLength: 0)
                    Text(when(first)).font(.system(.title2, design: .serif).bold()).minimumScaleFactor(0.7).lineLimit(1)
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        dot(first)
                        Text(name(first)).font(.subheadline).lineLimit(2).privacySensitive()
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            Text("Log a dose in HRT Daily to see what's next.").font(.subheadline)
        }
    }

    private var heading: some View {
        Text("Next treatment").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
    }

    private func dot(_ treatment: NextTreatment) -> some View {
        let c = treatment.color.count == 3 ? treatment.color : [0, 96, 155]
        return Circle().fill(Color(red: c[0] / 255, green: c[1] / 255, blue: c[2] / 255)).frame(width: 9, height: 9)
    }

    private func name(_ treatment: NextTreatment) -> String { treatment.name.isEmpty ? "Treatment" : treatment.name }

    private func when(_ treatment: NextTreatment) -> String {
        let calendar = Calendar(identifier: .gregorian), parts = treatment.date.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, let day = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) else { return "" }
        switch calendar.dateComponents([.day], from: calendar.startOfDay(for: entry.date), to: day).day ?? 0 {
        case ..<0: return "Overdue"
        case 0: return "Today"
        case 1: return "Tomorrow"
        case 2..<7: return day.formatted(.dateTime.weekday(.wide))
        default: return day.formatted(.dateTime.month(.abbreviated).day())
        }
    }
}

private struct WidgetBackground: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(Color(uiColor: .systemBackground), for: .widget)
        } else {
            content.padding().background(Color(uiColor: .systemBackground))
        }
    }
}
