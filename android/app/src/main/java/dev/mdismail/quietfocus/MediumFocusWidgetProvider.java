package dev.mdismail.quietfocus;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

public class MediumFocusWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = FocusWidgetHelper.buildRemoteViews(
                context,
                R.layout.widget_focus_medium,
                "medium",
                appWidgetId
            );
            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }
}
