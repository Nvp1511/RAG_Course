using System.Text.Json.Serialization;

namespace DocumentQA.Models;

public enum DocumentProcessingStatus { Unknown, Uploaded, Processing, Ready, Failed }

public sealed class User
{
    public string Id { get; set; } = "demo-student";
    public string Username { get; set; } = "Tài khoản kiểm thử";
    public string Email { get; set; } = "test@documentqa.local";
}

public sealed class Course
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string UserId { get; set; } = "demo-student";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.Now;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.Now;
    [JsonIgnore] public int DocumentCount { get; set; }
    [JsonIgnore] public string Detail => $"{DocumentCount} tài liệu · Cập nhật {UpdatedAt.LocalDateTime:dd/MM/yyyy HH:mm}";
}

public sealed class Document
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string CourseId { get; set; } = "";
    public string Filename { get; set; } = "";
    // Only an app-owned relative filename. Never an arbitrary command or source path.
    public string StoredName { get; set; } = "";
    public long Size { get; set; }
    public DateTimeOffset UploadedAt { get; set; } = DateTimeOffset.Now;
    public DocumentProcessingStatus Status { get; set; }
    public string Note { get; set; } = "";
    public string? SampleKey { get; set; }
    [JsonIgnore] public string Type => System.IO.Path.GetExtension(Filename).TrimStart('.').ToUpperInvariant();
    [JsonIgnore] public string SizeText => Size < 1024 ? $"{Size} B" : Size < 1024 * 1024 ? $"{Size / 1024d:0.#} KB" : $"{Size / (1024d * 1024):0.#} MB";
    [JsonIgnore] public string Metadata => $"{SizeText} · {UploadedAt.LocalDateTime:dd/MM HH:mm}";
    [JsonIgnore]
    public string StatusText => Status switch
    {
        DocumentProcessingStatus.Uploaded => "Đã tải lên",
        DocumentProcessingStatus.Processing => "Đang xử lý",
        DocumentProcessingStatus.Ready => "Sẵn sàng",
        DocumentProcessingStatus.Failed => "Xử lý thất bại",
        _ => "Trạng thái chưa xác định"
    };
}

// Frontend models; no backend conversation/citation schema has been supplied.
public sealed class SourceCitation
{
    public string DocumentId { get; set; } = "";
    public string Filename { get; set; } = "";
    public string Location { get; set; } = "";
    public string Excerpt { get; set; } = "";
    [JsonIgnore] public string Label => $"Xem nguồn · {Filename}";
}

public sealed class ChatMessage
{
    public string Role { get; set; } = "assistant";
    public string Text { get; set; } = "";
    public List<SourceCitation> Sources { get; set; } = [];
    [JsonIgnore] public string Author => Role == "user" ? "BẠN" : "TRẢ LỜI · DỮ LIỆU MINH HỌA";
    [JsonIgnore] public bool IsAnswer => Role == "assistant";
}

public sealed class Conversation
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string CourseId { get; set; } = "";
    public string Title { get; set; } = "Cuộc trò chuyện mới";
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.Now;
    public List<ChatMessage> Messages { get; set; } = [];
    [JsonIgnore] public string CourseName { get; set; } = "";
    [JsonIgnore] public string Detail => $"{CourseName} · {UpdatedAt.LocalDateTime:dd/MM/yyyy HH:mm}";
}

public sealed class DemoData
{
    public int Version { get; set; } = 1;
    public List<Course> Courses { get; set; } = [];
    public List<Document> Documents { get; set; } = [];
    public List<Conversation> Conversations { get; set; } = [];
}
