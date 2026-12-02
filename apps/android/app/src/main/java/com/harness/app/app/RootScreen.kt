package com.harness.app.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import com.harness.app.app.auth.AuthFlow
import com.harness.app.app.main.AppFlow
import com.harness.app.core.model.SessionState
import androidx.compose.ui.Modifier
import com.harness.app.design.components.feedback.Startup

/** Root of the app: switches between the two flows on the session state (D59). Each flow gets fresh view models. */
@Composable
internal fun RootScreen(viewModel: RootViewModel) {
    val state by viewModel.state.collectAsState()
    when (val current = state) {
        null -> Startup(Modifier.fillMaxSize())
        SessionState.SignedOut -> ViewModelStoreScope(key = "auth") { AuthFlow() }
        is SessionState.SignedIn -> ViewModelStoreScope(key = "app:${current.user.email}") { AppFlow(current.user) }
    }
}
