using System.IO;
using System.Text.Json;

namespace DocumentQA.Services;

public sealed class LayoutPreferences
{
    public double Width { get; set; } = 1440;
    public double Height { get; set; } = 900;
    public double DocumentPaneWidth { get; set; } = 280;
    public bool Maximized { get; set; }
    public bool RecentCoursesExpanded { get; set; }
    public void Normalize()
    {
        Width = double.IsFinite(Width) ? Math.Clamp(Width, 640, 7680) : 1440;
        Height = double.IsFinite(Height) ? Math.Clamp(Height, 480, 4320) : 900;
        DocumentPaneWidth = double.IsFinite(DocumentPaneWidth) ? Math.Clamp(DocumentPaneWidth, 220, 360) : 280;
    }
}

// Nonessential preferences are kept apart from course/history data.
public sealed class LayoutPreferencesStore(string? path = null)
{
    private readonly string filename = path ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DocumentQA", "window.json");
    public async Task<LayoutPreferences> LoadAsync()
    {
        try
        {
            if (!File.Exists(filename)) return new();
            var result = JsonSerializer.Deserialize<LayoutPreferences>(await File.ReadAllTextAsync(filename)) ?? new();
            result.Normalize();
            return result;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException) { return new(); }
    }
    public async Task SaveAsync(LayoutPreferences preferences)
    {
        preferences.Normalize();
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(filename))!);
        var temporary = filename + ".tmp";
        await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(preferences));
        File.Move(temporary, filename, true);
    }
}
