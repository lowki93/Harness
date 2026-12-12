package com.harness.app.screens.security

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import com.harness.app.R
import com.harness.app.design.components.content.BackBar
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.style.button.HarnessButtonVariant

/** Sign-in & security: Back, the title, and secondary buttons to Change email, Change password and Devices, then Delete account as a full-width danger button at the bottom. */
@Composable
internal fun SecurityScreen(viewModel: SecurityViewModel) {
    FormColumn(modifier = Modifier.fillMaxSize()) {
        BackBar(stringResource(R.string.security_title), onBack = viewModel::back, modifier = Modifier.fillMaxWidth())
        HarnessButton(
            text = stringResource(R.string.signed_in_change_email),
            onClick = viewModel::changeEmail,
            variant = HarnessButtonVariant.Secondary,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = stringResource(R.string.signed_in_change_password),
            onClick = viewModel::changePassword,
            variant = HarnessButtonVariant.Secondary,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = stringResource(R.string.signed_in_devices),
            onClick = viewModel::devices,
            variant = HarnessButtonVariant.Secondary,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.weight(1f))
        HarnessButton(
            text = stringResource(R.string.signed_in_delete_account),
            onClick = viewModel::deleteUser,
            variant = HarnessButtonVariant.Danger,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
