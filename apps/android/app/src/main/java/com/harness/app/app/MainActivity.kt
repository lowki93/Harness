package com.harness.app.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import com.harness.app.BuildConfig
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.screens.environment.EnvironmentPickerSheet
import com.harness.app.screens.environment.EnvironmentPickerViewModel

class MainActivity : ComponentActivity() {

    /** Debug builds only: shaking the device opens the environment picker (D9). */
    private var shakeDetector: ShakeDetector? = null

    /** Owned here, not by the composition, so `onStart` and `onStop` can open and close the live profile connection (D25). */
    private val rootViewModel by viewModels<RootViewModel> {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T =
                (application as HarnessApplication).dependencies.makeRootViewModel() as T
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val dependencies = (application as HarnessApplication).dependencies
        val picker: EnvironmentPickerViewModel? = if (BuildConfig.DEBUG) {
            val viewModel by viewModels<EnvironmentPickerViewModel> {
                object : ViewModelProvider.Factory {
                    @Suppress("UNCHECKED_CAST")
                    override fun <T : ViewModel> create(modelClass: Class<T>): T =
                        dependencies.makeEnvironmentPickerViewModel() as T
                }
            }
            viewModel
        } else {
            null
        }
        shakeDetector = picker?.let { ShakeDetector(it::onShake) }
        setContent {
            HarnessTheme {
                Surface(color = MaterialTheme.colorScheme.background) {
                    CompositionLocalProvider(LocalAppDependencies provides dependencies) {
                        RootScreen(rootViewModel)
                        picker?.let { EnvironmentPickerSheet(it) }
                    }
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        rootViewModel.setForeground(true)
    }

    override fun onStop() {
        rootViewModel.setForeground(false)
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        shakeDetector?.start(this)
    }

    override fun onPause() {
        shakeDetector?.stop(this)
        super.onPause()
    }
}
