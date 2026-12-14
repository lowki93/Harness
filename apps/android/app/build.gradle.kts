plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "com.harness.app"
    compileSdk {
        version = release(37) {
            minorApiLevel = 2
        }
    }

    defaultConfig {
        applicationId = "com.harness.app"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"

        // Debug builds pick one of these by shaking the device; release builds always use staging (D5, D9).
        buildConfigField("String", "DEV_API_BASE_URL", "\"https://equal-catering-tropics.ngrok-free.dev\"")
        buildConfigField("String", "STAGING_API_BASE_URL", "\"https://harness-staging.kevinbudain.fr/api\"")
    }

    buildFeatures {
        buildConfig = true
        compose = true
    }
}

// Push is optional (D39): the Firebase plugin only runs when the owner's google-services.json is present (gitignored),
// so CI and forks build without it and push is simply unavailable (AC29).
if (file("google-services.json").exists()) {
    apply(plugin = libs.plugins.google.services.get().pluginId)
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.material3)
    implementation(libs.coil.compose)
    implementation(libs.coil.network.okhttp)
    implementation(libs.kotlinx.coroutines.core)
    implementation(libs.kotlinx.serialization.json)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
}
