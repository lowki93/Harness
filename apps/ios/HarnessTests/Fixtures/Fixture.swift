import Foundation

/// Loads JSON fixtures from the test bundle.
enum Fixture {
    private final class BundleToken {}

    static func data(_ name: String) throws -> Data {
        guard let url = Bundle(for: BundleToken.self).url(forResource: name, withExtension: "json") else {
            throw URLError(.fileDoesNotExist)
        }
        return try Data(contentsOf: url)
    }
}
