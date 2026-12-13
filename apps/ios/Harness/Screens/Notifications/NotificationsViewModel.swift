import Observation

@MainActor
@Observable
final class NotificationsViewModel {
    /// The last list read, newest first. Items that were new when read keep their marker until the next read (AC8).
    private(set) var items: [NotificationItem] = []
    /// Unread in all, for the tab badge: zero once the tab has been shown and the API has them read.
    private(set) var unreadCount = 0
    /// The last failure, shown above the list; the list is kept as it was.
    private(set) var error: AuthError?
    private var hasLoaded = false
    /// The Notifications tab is on screen: what arrives is read as it is seen.
    private var isShown = false

    /// Nothing read yet: the screen shows a spinner instead of the empty state.
    var isLoading: Bool { !hasLoaded && error == nil }
    var isEmpty: Bool { hasLoaded && items.isEmpty }
    /// The API lists 50 at most: a full list says so in its footer.
    var showsLimitNote: Bool { items.count >= Self.listLimit }

    /// The count on the tab: hidden at zero, "99+" above 99.
    var badgeLabel: String? {
        switch unreadCount {
        case ...0: nil
        case 1...99: String(unreadCount)
        default: "99+"
        }
    }

    @ObservationIgnored private let repository: any NotificationRepository
    private static let listLimit = 50

    init(repository: any NotificationRepository) {
        self.repository = repository
    }

    /// Reads the list and the count, with no side effect: the badge stays honest while another tab is shown (D36).
    func refresh() async {
        do {
            let list = try await repository.notifications()
            items = list.items
            unreadCount = list.unreadCount
            hasLoaded = true
            error = nil
        } catch {
            show(error)
        }
    }

    /// The tab appears: reads the list, then marks everything read. The new ones stay marked on screen (AC8).
    /// A failed mark leaves the count for the next time the tab is shown.
    func show() async {
        isShown = true
        await refresh()
        guard unreadCount > 0 else { return }
        do {
            try await repository.markAllRead()
            unreadCount = 0
        } catch {
            // Retried the next time the tab appears or the app comes back.
        }
    }

    func hide() {
        isShown = false
    }

    /// The app came back: the shown tab reads and marks again, any other tab only refreshes its badge (D36).
    func foregrounded() async {
        if isShown {
            await show()
        } else {
            await refresh()
        }
    }
}

private extension NotificationsViewModel {
    func show(_ error: AuthError) {
        switch error {
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
        default: self.error = error
        }
    }
}
