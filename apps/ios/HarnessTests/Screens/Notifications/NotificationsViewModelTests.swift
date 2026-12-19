import Foundation
import Testing
@testable import Harness

@MainActor
struct NotificationsViewModelTests {
    private static func list(unread: Int = 2) -> NotificationList {
        NotificationList(items: [.fixture(id: "a"), .fixture(id: "b", isRead: true)], unreadCount: unread)
    }

    enum Refresh {
        /// AC9: the badge count comes from the list, with no side effect.
        @MainActor @Test static func givenUnreadItems_whenRefresh_thenKeepsItemsAndCountWithoutMarkingRead() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list(unread: 7))])
            let sut = NotificationsViewModel(repository: repository)

            await sut.refresh()

            #expect(sut.items.map(\.id) == ["a", "b"])
            #expect(sut.unreadCount == 7)
            #expect(await repository.calls == [.notifications])
        }

        @MainActor @Test static func givenNoRefreshYet_whenCreated_thenIsLoadingAndNotEmpty() {
            let sut = NotificationsViewModel(repository: NotificationRepositoryMock())

            #expect(sut.isLoading)
            #expect(!sut.isEmpty)
        }

        /// AC10.
        @MainActor @Test static func givenNoNotifications_whenRefresh_thenIsEmpty() async {
            let sut = NotificationsViewModel(repository: NotificationRepositoryMock())

            await sut.refresh()

            #expect(sut.isEmpty)
            #expect(!sut.isLoading)
        }

        @MainActor @Test static func givenFailure_whenRefresh_thenKeepsTheLastListAndShowsTheError() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list()), .failure(.transport)])
            let sut = NotificationsViewModel(repository: repository)
            await sut.refresh()

            await sut.refresh()

            #expect(sut.items.count == 2)
            #expect(sut.error == .transport)
        }

        @MainActor @Test static func givenEarlierError_whenRefreshSucceeds_thenErrorClears() async {
            let repository = NotificationRepositoryMock(listResults: [.failure(.transport), .success(NotificationsViewModelTests.list())])
            let sut = NotificationsViewModel(repository: repository)
            await sut.refresh()

            await sut.refresh()

            #expect(sut.error == nil)
        }

        /// The repository ended the session: the session state swaps the root, nothing to show here.
        @MainActor @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenRejectedSession_whenRefresh_thenShowsNoError(error: AuthError) async {
            let sut = NotificationsViewModel(repository: NotificationRepositoryMock(listResults: [.failure(error)]))

            await sut.refresh()

            #expect(sut.error == nil)
        }
    }

    enum Show {
        /// AC8: the new ones stay marked while shown, the count goes to zero once the API has them read.
        @MainActor @Test static func givenUnreadItems_whenShow_thenMarksAllReadAndKeepsTheNewMarkers() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list())])
            let sut = NotificationsViewModel(repository: repository)

            await sut.show()

            #expect(await repository.calls == [.notifications, .markAllRead])
            #expect(sut.unreadCount == 0)
            #expect(sut.items.map(\.isRead) == [false, true])
        }

        @MainActor @Test static func givenNothingUnread_whenShow_thenDoesNotCallMarkAllRead() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list(unread: 0))])
            let sut = NotificationsViewModel(repository: repository)

            await sut.show()

            #expect(await repository.calls == [.notifications])
        }

        @MainActor @Test static func givenMarkReadFails_whenShow_thenCountStaysForTheNextTry() async {
            let repository = NotificationRepositoryMock(
                listResults: [.success(NotificationsViewModelTests.list(unread: 2))],
                markReadResult: .failure(.transport)
            )
            let sut = NotificationsViewModel(repository: repository)

            await sut.show()

            #expect(sut.unreadCount == 2)
        }

        /// AC8: a read that failed shows nothing new, so nothing is marked read behind the user's back.
        @MainActor @Test static func givenReadFails_whenShow_thenDoesNotMarkRead() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list(unread: 2)), .failure(.transport)])
            let sut = NotificationsViewModel(repository: repository)
            await sut.refresh()

            await sut.show()

            #expect(await repository.calls == [.notifications, .notifications])
            #expect(sut.unreadCount == 2)
        }

        /// The flow ended (sign out) while the read was in flight: the next account is never marked read for this one.
        /// A count is already present, so only the `hasEnded` guard stops the mark.
        @MainActor @Test static func givenFlowEndsDuringRead_whenReadAnswers_thenDoesNotMarkRead() async {
            let repository = NotificationRepositoryMock(
                listResults: [.success(NotificationsViewModelTests.list(unread: 2)), .success(NotificationsViewModelTests.list(unread: 2))],
                holdingRead: 2
            )
            let sut = NotificationsViewModel(repository: repository)
            await sut.refresh()
            let show = Task { await sut.show() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()

            sut.end()
            await repository.release()
            await show.value

            #expect(await repository.calls == [.notifications, .notifications])
            #expect(sut.unreadCount == 2)
        }

        /// AC8: only the show whose read was applied marks read; an overtaken read never marks on a stale count.
        /// The applied show's mark fails here, so the count it left is the one a stale mark would wrongly trust.
        @MainActor @Test static func givenTwoShowsOverlap_whenTheFirstReadAnswersLast_thenOnlyTheAppliedReadMarks() async {
            let repository = NotificationRepositoryMock(
                listResults: [
                    .success(NotificationsViewModelTests.list(unread: 3)),
                    .success(NotificationList(items: [.fixture(id: "a"), .fixture(id: "b"), .fixture(id: "c")], unreadCount: 4))
                ],
                markReadResult: .failure(.transport),
                holdingRead: 1
            )
            let sut = NotificationsViewModel(repository: repository)
            let first = Task { await sut.show() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.show()

            await repository.release()
            await first.value

            let calls = await repository.calls
            #expect(calls == [.notifications, .notifications, .markAllRead])
            #expect(sut.items.count == 3)
            // The applied show's mark failed: the count stays for the next try, and the overtaken show did not mark on its stale one.
            #expect(sut.unreadCount == 4)
        }

        /// A refresh that started before the mark and answers after it must not bring the old count back.
        @MainActor @Test static func givenSlowRefreshStartedBeforeShow_whenItAnswersAfterMarkRead_thenCountStaysZero() async {
            let repository = NotificationRepositoryMock(
                listResults: [.success(NotificationsViewModelTests.list(unread: 5)), .success(NotificationsViewModelTests.list(unread: 2))],
                holdingRead: 1
            )
            let sut = NotificationsViewModel(repository: repository)
            let slow = Task { await sut.refresh() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.show()

            await repository.release()
            await slow.value

            #expect(sut.unreadCount == 0)
            #expect(sut.items.count == 2)
        }

        /// A foreground refresh that started while the mark was in flight sees the old count: it must not undo the mark.
        @MainActor @Test static func givenRefreshStartedDuringMarkRead_whenItAnswersAfterTheMark_thenCountStaysZero() async {
            let repository = NotificationRepositoryMock(
                listResults: [.success(NotificationsViewModelTests.list(unread: 2)), .success(NotificationsViewModelTests.list(unread: 2))],
                holdingRead: 2,
                holdsMarkRead: true
            )
            let sut = NotificationsViewModel(repository: repository)
            let show = Task { await sut.show() }
            var marking = repository.markStarted.makeAsyncIterator()
            await marking.next()
            let refresh = Task { await sut.refresh() }
            var held = repository.heldCallStarted.makeAsyncIterator()
            await held.next()

            await repository.releaseMarkRead()
            await show.value
            await repository.release()
            await refresh.value

            #expect(sut.unreadCount == 0)
        }

        @MainActor @Test static func givenReadAfterShow_whenRefreshAgain_thenItemsComeBackRead() async {
            let repository = NotificationRepositoryMock(listResults: [
                .success(NotificationsViewModelTests.list()),
                .success(NotificationList(items: [.fixture(id: "a", isRead: true)], unreadCount: 0)),
            ])
            let sut = NotificationsViewModel(repository: repository)
            await sut.show()

            await sut.refresh()

            #expect(sut.items.map(\.isRead) == [true])
        }
    }

    enum Foreground {
        /// D36: refreshed on foreground. Not shown: only the badge.
        @MainActor @Test static func givenNotShown_whenForegrounded_thenOnlyRefreshes() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list())])
            let sut = NotificationsViewModel(repository: repository)

            await sut.foregrounded()

            #expect(await repository.calls == [.notifications])
            #expect(sut.unreadCount == 2)
        }

        /// Shown while the app was away: what arrived meanwhile is marked read as it is seen.
        @MainActor @Test static func givenShown_whenForegrounded_thenRefreshesAndMarksRead() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list())])
            let sut = NotificationsViewModel(repository: repository)
            await sut.show()

            await sut.foregrounded()

            #expect(await repository.calls == [.notifications, .markAllRead, .notifications, .markAllRead])
        }

        @MainActor @Test static func givenHidden_whenForegrounded_thenOnlyRefreshes() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list())])
            let sut = NotificationsViewModel(repository: repository)
            await sut.show()
            sut.hide()

            await sut.foregrounded()

            #expect(await repository.calls == [.notifications, .markAllRead, .notifications])
        }
    }

    enum Signal {
        /// AC1, AC2: tab hidden, a signal refreshes the badge and its label, with no side effect.
        @MainActor @Test static func givenHidden_whenNotificationsChanged_thenOnlyRefreshesTheBadge() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list(unread: 1)), .success(NotificationsViewModelTests.list(unread: 100))])
            let sut = NotificationsViewModel(repository: repository)
            await sut.refresh()

            await sut.notificationsChanged()

            #expect(await repository.calls == [.notifications, .notifications])
            #expect(sut.unreadCount == 100)
            #expect(sut.badgeLabel == "99+")
        }

        /// AC4, AC7: tab shown, the new item is listed marked as new, then everything is read and the count is 0.
        @MainActor @Test static func givenShown_whenNotificationsChanged_thenListsNewItemMarkedThenMarksReadAndCountIsZero() async {
            let arrived = NotificationList(items: [.fixture(id: "c"), .fixture(id: "a", isRead: true)], unreadCount: 1)
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list(unread: 0)), .success(arrived)])
            let sut = NotificationsViewModel(repository: repository)
            await sut.show()

            await sut.notificationsChanged()

            #expect(await repository.calls == [.notifications, .notifications, .markAllRead])
            #expect(sut.items.map(\.id) == ["c", "a"])
            #expect(sut.items.first?.isRead == false)
            #expect(sut.unreadCount == 0)
            #expect(sut.badgeLabel == nil)
        }

        /// AC4, AC8, D21: the API echoes our own markAllRead as a signal; the all-read list it returns keeps the new markers of the shown tab.
        @MainActor @Test static func givenShown_whenEchoOfOwnMarkReadAnswersAllRead_thenItemsStayNewAndNothingIsMarkedAgain() async {
            let allRead = NotificationList(items: [.fixture(id: "a", isRead: true), .fixture(id: "b", isRead: true)], unreadCount: 0)
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list(unread: 2)), .success(allRead)])
            let sut = NotificationsViewModel(repository: repository)
            await sut.show()

            await sut.notificationsChanged()

            #expect(await repository.calls == [.notifications, .markAllRead, .notifications])
            #expect(sut.isNew(sut.items[0]))
            #expect(!sut.isNew(sut.items[1]))
        }

        /// AC8: the markers last while the tab stays shown; shown again, the read items are no longer new.
        @MainActor @Test static func givenFreshItems_whenHiddenThenShownAgainAllRead_thenNoItemIsNew() async {
            let allRead = NotificationList(items: [.fixture(id: "a", isRead: true), .fixture(id: "b", isRead: true)], unreadCount: 0)
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list(unread: 2)), .success(allRead)])
            let sut = NotificationsViewModel(repository: repository)
            await sut.show()

            sut.hide()
            await sut.show()

            #expect(sut.items.allSatisfy { !sut.isNew($0) })
        }

        /// AC8: a signal after the flow ended writes nothing.
        @MainActor @Test static func givenFlowEnded_whenNotificationsChanged_thenWritesNothing() async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list(unread: 4))])
            let sut = NotificationsViewModel(repository: repository)
            sut.end()

            await sut.notificationsChanged()

            #expect(sut.unreadCount == 0)
            #expect(sut.items.isEmpty)
        }
    }

    enum Badge {
        @MainActor @Test(arguments: [(0, String?.none), (3, "3"), (99, "99"), (100, "99+"), (250, "99+")])
        static func givenUnreadCount_whenBadgeLabel_thenHiddenAtZeroAndCappedAt99(count: Int, expectedLabel: String?) async {
            let repository = NotificationRepositoryMock(listResults: [.success(NotificationList(items: [], unreadCount: count))])
            let sut = NotificationsViewModel(repository: repository)

            await sut.refresh()

            #expect(sut.badgeLabel == expectedLabel)
        }
    }

    enum Footer {
        /// The list is capped by the API at 50: the footer says so (design NotificationRow).
        @MainActor @Test static func givenFiftyItems_whenLoaded_thenShowsTheLimitNote() async {
            let items = (0..<50).map { NotificationItem.fixture(id: "n\($0)") }
            let sut = NotificationsViewModel(repository: NotificationRepositoryMock(listResults: [.success(NotificationList(items: items, unreadCount: 0))]))

            await sut.refresh()

            #expect(sut.showsLimitNote)
        }

        @MainActor @Test static func givenFewItems_whenLoaded_thenNoLimitNote() async {
            let sut = NotificationsViewModel(repository: NotificationRepositoryMock(listResults: [.success(NotificationsViewModelTests.list())]))

            await sut.refresh()

            #expect(!sut.showsLimitNote)
        }
    }
}
