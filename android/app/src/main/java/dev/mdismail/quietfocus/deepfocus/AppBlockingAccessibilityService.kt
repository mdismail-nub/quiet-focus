package dev.mdismail.quietfocus.deepfocus

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.view.accessibility.AccessibilityEvent

class AppBlockingAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var isServiceConnected: Boolean = false
            private set
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isServiceConnected = true
        val existingInfo = serviceInfo ?: AccessibilityServiceInfo()
        existingInfo.eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
        existingInfo.feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
        existingInfo.notificationTimeout = 50L
        existingInfo.flags = AccessibilityServiceInfo.DEFAULT
        serviceInfo = existingInfo
        DeepFocusManager.onAccessibilityServiceStateChanged(applicationContext, true)
        DeepFocusManager.reconcileOnBootOrRestore(applicationContext)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString()?.trim() ?: return
        if (pkg.isEmpty()) return
        // Pass Service context (`this`) so Android 14+ / Samsung BAL exemptions apply cleanly
        DeepFocusManager.handleForegroundPackageChanged(this, pkg)
    }

    override fun onInterrupt() {
        isServiceConnected = false
        DeepFocusManager.onAccessibilityServiceStateChanged(applicationContext, false)
    }

    override fun onUnbind(intent: android.content.Intent?): Boolean {
        isServiceConnected = false
        DeepFocusManager.onAccessibilityServiceStateChanged(applicationContext, false)
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        isServiceConnected = false
        DeepFocusManager.onAccessibilityServiceStateChanged(applicationContext, false)
        super.onDestroy()
    }
}
