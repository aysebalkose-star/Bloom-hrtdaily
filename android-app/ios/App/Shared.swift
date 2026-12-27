import Foundation

/// What the app hands to the Home Screen widget. Used by both.
struct NextTreatment: Codable, Hashable {
    var name: String // empty while the app is locked with Face ID
    var date: String // 2026-12-31
    var color: [Double] // red, green, blue, 0 to 255

    private static var file: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.hrtdaily.app")?.appending(path: "next.json")
    }

    static func load() -> [NextTreatment] {
        guard let file, let data = try? Data(contentsOf: file) else { return [] }
        return (try? JSONDecoder().decode([NextTreatment].self, from: data)) ?? []
    }

    static func save(_ list: [NextTreatment]) throws {
        guard var file else { throw CocoaError(.fileNoSuchFile) }
        try JSONEncoder().encode(list).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true // Apple doesn't allow health information in iCloud
        try file.setResourceValues(values)
    }
}
