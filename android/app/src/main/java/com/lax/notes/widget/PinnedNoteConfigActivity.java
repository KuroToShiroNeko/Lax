package com.lax.notes.widget;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.ListView;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import com.lax.notes.R;
import java.util.ArrayList;
import java.util.List;

/**
 * Configuration activity launched when adding or reconfiguring Pinned Note Widget.
 */
public class PinnedNoteConfigActivity extends AppCompatActivity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    private static final class OptionRow {
        final String id;
        final String title;
        final String subtitle;

        OptionRow(String id, String title, String subtitle) {
            this.id = id;
            this.title = title;
            this.subtitle = subtitle;
        }
    }

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);

        Intent intent = getIntent();
        if (intent != null && intent.getExtras() != null) {
            appWidgetId = intent
                .getExtras()
                .getInt(
                    AppWidgetManager.EXTRA_APPWIDGET_ID,
                    AppWidgetManager.INVALID_APPWIDGET_ID
                );
        }
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }

        setContentView(R.layout.activity_pinned_note_config);

        LaxWidgetStore.Snapshot snapshot = LaxWidgetStore.loadSnapshot(this);
        List<OptionRow> rows = new ArrayList<>();
        rows.add(
            new OptionRow(
                LaxWidgetStore.AUTO_DAILY_SENTINEL,
                "AUTO • TODAY'S DAILY NOTE",
                "Automatically follows today's Daily Note or pinned scratchpad"
            )
        );

        if (!snapshot.vaultLocked) {
            for (LaxWidgetStore.WidgetNote note : snapshot.notes) {
                rows.add(
                    new OptionRow(
                        note.id,
                        note.title,
                        note.updatedLabel.isEmpty()
                            ? "Local note"
                            : "Updated " + note.updatedLabel
                    )
                );
            }
        }

        ListView listView = findViewById(R.id.config_note_list);
        ArrayAdapter<OptionRow> adapter = new ArrayAdapter<OptionRow>(
            this,
            R.layout.item_pinned_note_option,
            rows
        ) {
            @NonNull
            @Override
            public View getView(
                int position,
                @Nullable View convertView,
                @NonNull ViewGroup parent
            ) {
                View view = convertView;
                if (view == null) {
                    view = LayoutInflater
                        .from(getContext())
                        .inflate(
                            R.layout.item_pinned_note_option,
                            parent,
                            false
                        );
                }
                OptionRow item = getItem(position);
                if (item != null) {
                    ((TextView) view.findViewById(R.id.config_item_title))
                        .setText(item.title);
                    ((TextView) view.findViewById(R.id.config_item_subtitle))
                        .setText(item.subtitle);
                }
                return view;
            }
        };
        listView.setAdapter(adapter);
        listView.setOnItemClickListener((parent, view, position, id) -> {
            OptionRow chosen = rows.get(position);
            LaxWidgetStore.setPinnedNoteId(this, appWidgetId, chosen.id);

            AppWidgetManager manager = AppWidgetManager.getInstance(this);
            if (manager != null) {
                PinnedNoteWidgetProvider.updateWidgets(
                    this,
                    manager,
                    new int[] { appWidgetId }
                );
            }

            Intent resultValue = new Intent();
            resultValue.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            setResult(RESULT_OK, resultValue);
            finish();
        });
    }
}
