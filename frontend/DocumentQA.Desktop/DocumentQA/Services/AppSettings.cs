using System.IO;
using System.Text.Json;

namespace DocumentQA.Services;

public sealed class AppSettings
{
    public string Mode { get; set; } = "Demo";
    public int MaxUploadMegabytes { get; set; } = 25;
    public string[] AllowedExtensions { get; set; } = [".pdf", ".docx", ".txt"];
    public static AppSettings Load(string? configurationPath = null)
    {
        var path = configurationPath ?? Path.Combine(AppContext.BaseDirectory, "appsettings.json");
        AppSettings settings;
        try { settings = File.Exists(path) ? JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(path)) ?? throw new JsonException() : new(); }
        catch (JsonException ex) { throw new InvalidOperationException("Không đọc được appsettings.json. Kiểm tra cú pháp cấu hình.", ex); }
        if (settings.Mode != "Demo") throw new InvalidOperationException("Chế độ Real chưa có contract API. Hãy cấu hình Mode là Demo hoặc triển khai các service backend trước.");
        if (settings.MaxUploadMegabytes is < 1 or > 1024) throw new InvalidOperationException("Giới hạn tệp phải từ 1 đến 1024 MB.");
        if (settings.AllowedExtensions == null || settings.AllowedExtensions.Length == 0 || settings.AllowedExtensions.Any(x => x is not (".pdf" or ".docx" or ".txt")))
            throw new InvalidOperationException("Demo chỉ hỗ trợ cấu hình PDF, DOCX và TXT.");
        return settings;
    }
}
