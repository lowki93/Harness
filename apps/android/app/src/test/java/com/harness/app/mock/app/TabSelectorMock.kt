package com.harness.app.mock.app

import com.harness.app.app.main.AppTab
import com.harness.app.app.main.TabSelector

/** Records the tabs a view model asks to show. */
internal class TabSelectorMock : TabSelector {
    private val recordedSelections = mutableListOf<AppTab>()
    val selections: List<AppTab> get() = recordedSelections

    override fun select(tab: AppTab) {
        recordedSelections += tab
    }
}
