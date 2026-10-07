using System.IO;
using System.Text.Json;
using DocumentQA.Models;

namespace DocumentQA.Services;

// Each operation works on a detached snapshot. A failed disk write never commits UI data.
public sealed class DemoStore
{
    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly JsonSerializerOptions json = new() { WriteIndented = true };
    private DemoData? cached;
    public string Root { get; }
    public string FilesRoot => Path.Combine(Root, "files");
    private string DataPath => Path.Combine(Root, "demo.json");
    public DemoStore(string? root = null) => Root = root ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DocumentQA", "demo-student");

    public async Task<T> ReadAsync<T>(Func<DemoData, T> action, CancellationToken ct = default)
    {
        await gate.WaitAsync(ct);
        try { return await Task.Run(async () => { await LoadAsync(ct); ct.ThrowIfCancellationRequested(); return action(Clone(cached!)); }, ct).ConfigureAwait(false); }
        finally { gate.Release(); }
    }
    public async Task<T> ChangeAsync<T>(Func<DemoData, T> action, CancellationToken ct = default)
    {
        await gate.WaitAsync(ct);
        try
        {
            return await Task.Run(async () =>
            {
                await LoadAsync(ct);
                ct.ThrowIfCancellationRequested();
                var next = Clone(cached!);
                var result = action(next);
                Validate(next);
                // Detach the cache from objects returned to callers before committing.
                var committed = Clone(next);
                await SaveAsync(next, ct);
                cached = committed;
                return result;
            }, ct).ConfigureAwait(false);
        }
        finally { gate.Release(); }
    }
    private static DemoData Clone(DemoData data) => JsonSerializer.Deserialize<DemoData>(JsonSerializer.SerializeToUtf8Bytes(data))!;
    private void Validate(DemoData data)
    {
        if (data.Version != 1 || data.Courses == null || data.Documents == null || data.Conversations == null)
            throw new JsonException("Cấu trúc dữ liệu không hợp lệ.");
        var courseIds = new HashSet<string>();
        var documentIds = new HashSet<string>();
        var conversationIds = new HashSet<string>();
        foreach (var c in data.Courses)
            if (c == null || string.IsNullOrWhiteSpace(c.Id) || !courseIds.Add(c.Id) || string.IsNullOrWhiteSpace(c.Name) || c.Description == null || c.UserId != "demo-student")
                throw new JsonException("Dữ liệu môn học không hợp lệ.");
        foreach (var d in data.Documents)
        {
            if (d == null || string.IsNullOrWhiteSpace(d.Id) || !documentIds.Add(d.Id) || !courseIds.Contains(d.CourseId) || string.IsNullOrWhiteSpace(d.Filename) || d.Note == null || d.Size < 0)
                throw new JsonException("Dữ liệu tài liệu không hợp lệ.");
            SafeFile(d.StoredName);
        }
        foreach (var c in data.Conversations)
        {
            if (c == null || string.IsNullOrWhiteSpace(c.Id) || !conversationIds.Add(c.Id) || !courseIds.Contains(c.CourseId) || c.Title == null || c.Messages == null)
                throw new JsonException("Dữ liệu hội thoại không hợp lệ.");
            foreach (var m in c.Messages)
            {
                if (m == null || m.Text == null || m.Role is not ("user" or "assistant") || m.Sources == null)
                    throw new JsonException("Dữ liệu tin nhắn không hợp lệ.");
                foreach (var source in m.Sources)
                    if (source == null || string.IsNullOrWhiteSpace(source.DocumentId) || source.Filename == null || source.Location == null || source.Excerpt == null
                        || data.Documents.Any(d => d.Id == source.DocumentId && d.CourseId != c.CourseId))
                        throw new JsonException("Dữ liệu trích dẫn không hợp lệ.");
            }
        }
    }
    private async Task LoadAsync(CancellationToken ct)
    {
        if (cached != null) return;
        Directory.CreateDirectory(FilesRoot);
        if (File.Exists(DataPath))
        {
            try
            {
                await using var stream = File.OpenRead(DataPath);
                var data = await JsonSerializer.DeserializeAsync<DemoData>(stream, json, ct) ?? throw new JsonException();
                Validate(data);
                cached = data;
            }
            catch (JsonException ex) { throw new IOException("Không đọc được dữ liệu demo. Tệp hiện tại được giữ nguyên; kiểm tra demo.json hoặc bản .bak trong AppData.", ex); }
        }
        else
        {
            var seed = await DemoSeed.CreateAsync(FilesRoot, ct);
            await SaveAsync(seed, ct);
            cached = seed;
        }
    }
    private async Task SaveAsync(DemoData data, CancellationToken ct)
    {
        var temp = DataPath + ".tmp";
        await using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, true))
        {
            await JsonSerializer.SerializeAsync(stream, data, json, ct);
            await stream.FlushAsync(ct);
        }
        ct.ThrowIfCancellationRequested();
        if (File.Exists(DataPath)) File.Replace(temp, DataPath, DataPath + ".bak");
        else File.Move(temp, DataPath);
    }
    public string SafeFile(string storedName)
    {
        if (string.IsNullOrWhiteSpace(storedName) || storedName is "." or ".." || storedName.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || storedName != Path.GetFileName(storedName))
            throw new IOException("Đường dẫn tài liệu không hợp lệ.");
        var path = Path.GetFullPath(Path.Combine(FilesRoot, storedName));
        if (!path.StartsWith(Path.GetFullPath(FilesRoot) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new IOException("Tài liệu nằm ngoài thư mục ứng dụng.");
        return path;
    }
}
