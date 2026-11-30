/// A DTO that maps itself to a domain model.
protocol ModelConvertible: Sendable {
    associatedtype Model: Sendable

    func toModel() throws -> Model
}

/// How an array conversion treats elements that fail to map.
enum ArrayConversionStrategy {
    /// Throw on the first failing element.
    case allElements
    /// Skip failing elements and keep the rest.
    case dropFailingElements
}

extension Array where Element: ModelConvertible {
    func toDomainModel(_ strategy: ArrayConversionStrategy) throws -> [Element.Model] {
        switch strategy {
        case .allElements:
            try map { try $0.toModel() }
        case .dropFailingElements:
            compactMap { try? $0.toModel() }
        }
    }
}
