import Foundation

/// What the app hands to the Home Screen widget. Used by both.
struct NextTreatment: Codable, Hashable {
    var id: Double? // the treatment, so "Taken" on a reminder can move the widget on
    var name: String // empty while the app is locked with Face ID
    var date: String // 2026-12-31
    var then: String? // the day after that one
    var color: [Double] // red, green, blue, 0 to 255

    private static var file: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.hrtdaily.app")?.appending(path: "next.json")
    }

    static func load() -> [NextTreatment] {
        guard let file, let data = try? Data(contentsOf: file) else { return [] }
        return (try? JSONDecoder().decode([NextTreatment].self, from: data)) ?? []
    }

    /// Doses logged from a reminder: move on to the day after, until the app opens and works it out again.
    static func logged(_ ids: [Double]) throws {
        let list = load().compactMap { treatment -> NextTreatment? in
            guard let id = treatment.id, ids.contains(id) else { return treatment }
            guard let then = treatment.then else { return nil }
            var treatment = treatment
            treatment.date = then
            return treatment
        }
        try save(list.sorted { $0.date < $1.date })
    }

    static func save(_ list: [NextTreatment]) throws {
        guard var file else { throw CocoaError(.fileNoSuchFile) }
        try JSONEncoder().encode(list).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true // Apple doesn't allow health information in iCloud
        try file.setResourceValues(values)
    }
}
