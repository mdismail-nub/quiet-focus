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
        serviceInfo = AccessibilityServiceInfo().apply {
            eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
            feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
            notificationTimeout = 120L
            flags = AccessibilityServiceInfo.DEFAULT
        }
        DeepFocusManager.onAccessibilityServiceStateChanged(applicationContext, true)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString()?.trim() ?: return
        if (pkg.isEmpty()) return
        DeepFocusManager.handleForegroundPackageChanged(applicationContext, pkg)
    }

    override fun onInterrupt() {
        isServiceConnected = false
        DeepFocusManager.onAccessibilityServiceStateChanged(applicationContext, false)
    }

    override fun onDestroy() {
        isServiceConnected = false
        DeepFocusManager.onAccessibilityServiceStateChanged(applicationContext, false)
        super.onDestroy()
    }
}
