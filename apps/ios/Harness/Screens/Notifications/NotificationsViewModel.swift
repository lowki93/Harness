import Observation

@MainActor
@Observable
final class NotificationsViewModel {
    /// The last list read, newest first. Items that were new when read keep their marker while the tab stays shown (AC8).
    private(set) var items: [NotificationItem] = []
    /// Unread in all, for the tab badge: zero once the tab has been shown and the API has them read.
    private(set) var unreadCount = 0
    /// The last failure, shown above the list; the list is kept as it was.
    private(set) var error: AuthError?
    private var hasLoaded = false
    /// The Notifications tab is on screen: what arrives is read as it is seen.
    private var isShown = false
    /// Numbers each read; only the newest one still to answer may write, and a mark-read overtakes all that started before it.
    private var readSequence = 0
    private var hasEnded = false
    /// Ids that were unread when read while the tab was shown: they keep their marker until the tab is hidden, even after the echo of our own mark-read lists them read.
    private var freshIDs: Set<String> = []

    /// Nothing read yet: the screen shows placeholders instead of the empty state.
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
    /// Returns whether this read was applied. A read that a later read or a mark-read overtook, or that answers after the flow ended,
    /// writes nothing and returns false: one writer at a time, so a slow answer never brings back an old count or list.
    @discardableResult
    func refresh() async -> Bool {
        readSequence += 1
        let sequence = readSequence
        do {
            let list = try await repository.notifications()
            guard isCurrent(sequence) else { return false }
            if isShown { freshIDs.formUnion(list.items.filter { !$0.isRead }.map(\.id)) }
            items = list.items
            unreadCount = list.unreadCount
            hasLoaded = true
            error = nil
            return true
        } catch {
            if isCurrent(sequence) { show(error) }
            return false
        }
    }

    /// The tab appears: reads the list, then marks everything read. The new ones stay marked on screen (AC8).
    /// Nothing is marked after a failed read, or once the flow ended. A failed mark leaves the count for the next time.
    func show() async {
        isShown = true
        guard await refresh(), !hasEnded, unreadCount > 0 else { return }
        do {
            try await repository.markAllRead()
            guard !hasEnded else { return }
            // Reads that started before this answer see the old count: they are overtaken.
            readSequence += 1
            unreadCount = 0
        } catch {
            // Retried the next time the tab appears or the app comes back.
        }
    }

    /// The signed-in flow is gone: nothing in flight may mark read or write again, so it never reaches the next session.
    func end() {
        hasEnded = true
        freshIDs = []
    }

    /// Whether the row wears the "new" marker: unread, or unread when it arrived while the tab has stayed shown.
    func isNew(_ item: NotificationItem) -> Bool {
        !item.isRead || freshIDs.contains(item.id)
    }

    func hide() {
        isShown = false
        freshIDs = []
    }

    /// The app came back: the shown tab reads and marks again, any other tab only refreshes its badge (D36).
    func foregrounded() async {
        await readAgain()
    }

    /// A signal on the profile stream says a notification was created or read elsewhere: same as coming back to the app (D7, D18).
    func notificationsChanged() async {
        await readAgain()
    }
}

private extension NotificationsViewModel {
    func readAgain() async {
        if isShown {
            await show()
        } else {
            await refresh()
        }
    }

    func isCurrent(_ sequence: Int) -> Bool {
        !hasEnded && sequence == readSequence
    }

    func show(_ error: AuthError) {
        switch error {
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
        default: self.error = error
        }
    }
}
