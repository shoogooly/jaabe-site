package ir.jaabehaknegar.sales;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

// Only the temporary JPEG can be shared with the camera, by per-URI grant.
public class CaptureProvider extends ContentProvider {
    static final Uri PHOTO = Uri.parse("content://ir.jaabehaknegar.sales.capture/engraving.jpg");
    static File file(Context context) { return new File(context.getCacheDir(), "engraving.jpg"); }
    public boolean onCreate() { return true; }
    public String getType(Uri uri) { return "image/jpeg"; }
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!PHOTO.equals(uri)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(getContext()), ParcelFileDescriptor.parseMode(mode));
    }
    public Cursor query(Uri uri, String[] projection, String sel, String[] args, String sort) {
        String[] columns = projection != null ? projection : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String column : columns) {
            if (OpenableColumns.SIZE.equals(column)) row.add(file(getContext()).length());
            else row.add(OpenableColumns.DISPLAY_NAME.equals(column) ? "engraving.jpg" : null);
        }
        return cursor;
    }
    public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
    public int delete(Uri uri, String s, String[] a) { return 0; }
    public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}
