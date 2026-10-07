using System.IO;
using DocumentQA.Models;

namespace DocumentQA.Services;

public sealed class TestAuthService : IAuthService
{
    public const string TestEmail = "test@documentqa.local";
    public const string TestPassword = "Test1234!";
    public Task<User> SignInAsync(string email, string password, CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();
        if (!string.Equals(email.Trim(), TestEmail, StringComparison.OrdinalIgnoreCase) || !string.Equals(password, TestPassword, StringComparison.Ordinal))
            throw new InvalidOperationException("Email hoặc mật khẩu không đúng.");
        return Task.FromResult(new User());
    }
    public void SignOut() { }
}

public static class QuestionScope
{
    public static IEnumerable<Document> Ready(IEnumerable<Document> documents, string courseId) => documents.Where(d => d.CourseId == courseId && d.Status == DocumentProcessingStatus.Ready);
}

public sealed class DemoServices(DemoStore store, AppSettings settings) : ICourseService, IDocumentService, IChatService
{
    public Task<IReadOnlyList<Course>> ListCoursesAsync(CancellationToken ct = default) => store.ReadAsync<IReadOnlyList<Course>>(data =>
    {
        var counts = data.Documents.GroupBy(d => d.CourseId).ToDictionary(g => g.Key, g => g.Count());
        foreach (var c in data.Courses) c.DocumentCount = counts.GetValueOrDefault(c.Id);
        return data.Courses.OrderByDescending(c => c.UpdatedAt).ToList();
    }, ct);
    public Task<Course> CreateCourseAsync(string name, string description, CancellationToken ct = default) => store.ChangeAsync(data =>
    {
        if (string.IsNullOrWhiteSpace(name)) throw new InvalidOperationException("Nhập tên môn học.");
        if (name.Trim().Length > 120) throw new InvalidOperationException("Tên môn học tối đa 120 ký tự.");
        if (description.Length > 1000) throw new InvalidOperationException("Mô tả môn học tối đa 1.000 ký tự.");
        var course = new Course { Name = name.Trim(), Description = description.Trim() };
        data.Courses.Add(course);
        return course;
    }, ct);
    public Task DeleteCourseAsync(string id, CancellationToken ct = default) => store.ChangeAsync(data =>
    {
        RequireCourse(data, id);
        data.Courses.RemoveAll(c => c.Id == id);
        data.Documents.RemoveAll(d => d.CourseId == id);
        data.Conversations.RemoveAll(c => c.CourseId == id);
        // Copies are retained, not source files. Avoid filesystem/JSON partial deletion.
        return true;
    }, ct);
    public Task<IReadOnlyList<Document>> ListDocumentsAsync(string courseId, CancellationToken ct = default) => store.ReadAsync<IReadOnlyList<Document>>(data =>
    {
        RequireCourse(data, courseId);
        foreach (var d in data.Documents.Where(d => d.CourseId == courseId && d.Status == DocumentProcessingStatus.Ready))
            if (!File.Exists(store.SafeFile(d.StoredName))) { d.Status = DocumentProcessingStatus.Failed; d.Note = "Không tìm thấy bản sao trên máy. Xóa tài liệu rồi thêm lại."; }
        return data.Documents.Where(d => d.CourseId == courseId).OrderByDescending(d => d.UploadedAt).ToList();
    }, ct);
    public Task<Document> UploadAsync(string courseId, string path, CancellationToken ct = default) => Task.Run(async () =>
    {
        var ext = Path.GetExtension(path).ToLowerInvariant();
        if (!settings.AllowedExtensions.Contains(ext)) throw new InvalidOperationException("Định dạng không hỗ trợ. Chọn " + string.Join(", ", settings.AllowedExtensions) + ".");
        var info = new FileInfo(path);
        var max = settings.MaxUploadMegabytes * 1024L * 1024;
        if (!info.Exists) throw new IOException("Không tìm thấy tệp đã chọn.");
        if (info.Length == 0 || info.Length > max) throw new InvalidOperationException($"Tệp phải có nội dung và không vượt quá {settings.MaxUploadMegabytes} MB.");
        await store.ReadAsync(data => { RequireCourse(data, courseId); return true; }, ct);
        var document = new Document { CourseId = courseId, Filename = info.Name, StoredName = Guid.NewGuid().ToString("N") + ext, Status = DocumentProcessingStatus.Uploaded, Size = info.Length, Note = "Bản sao cục bộ; chưa phân tích nội dung." };
        var destination = store.SafeFile(document.StoredName);
        try
        {
            await using (var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true))
            await using (var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true))
            {
                if (input.Length == 0 || input.Length > max) throw new IOException("Dung lượng tệp đã thay đổi; hãy chọn lại.");
                await input.CopyToAsync(output, ct);
                document.Size = output.Length;
            }
            return await store.ChangeAsync(data =>
            {
                var course = RequireCourse(data, courseId);
                data.Documents.Add(document);
                course.UpdatedAt = DateTimeOffset.Now;
                return document;
            }, ct);
        }
        catch
        {
            try { if (File.Exists(destination)) File.Delete(destination); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* Preserve the original upload error. */ }
            throw;
        }
    }, ct);
    public async Task ProcessAsync(string documentId, CancellationToken ct = default)
    {
        var shouldProcess = await store.ChangeAsync(data =>
        {
            var doc = data.Documents.Find(d => d.Id == documentId);
            if (doc == null || doc.Status is not (DocumentProcessingStatus.Uploaded or DocumentProcessingStatus.Processing)) return false;
            doc.Status = DocumentProcessingStatus.Processing;
            doc.Note = "Đang xử lý cục bộ; nội dung tệp chưa được đọc.";
            return true;
        }, ct);
        if (!shouldProcess) return;
        await Task.Delay(1400, ct);
        await store.ChangeAsync(data =>
        {
            var doc = data.Documents.Find(d => d.Id == documentId);
            if (doc == null) return false;
            doc.Status = File.Exists(store.SafeFile(doc.StoredName)) ? DocumentProcessingStatus.Ready : DocumentProcessingStatus.Failed;
            doc.Note = doc.Status == DocumentProcessingStatus.Ready ? "Đã lưu tệp trên máy. Nội dung chưa được phân tích; câu trả lời sử dụng tài liệu mẫu có sẵn." : "Không tìm thấy bản sao tài liệu. Xóa rồi thêm lại.";
            return true;
        }, ct);
    }
    public Task DeleteDocumentAsync(string id, CancellationToken ct = default) => store.ChangeAsync(data =>
    {
        var doc = data.Documents.Find(d => d.Id == id) ?? throw new InvalidOperationException("Tài liệu không còn tồn tại.");
        data.Documents.Remove(doc);
        RequireCourse(data, doc.CourseId).UpdatedAt = DateTimeOffset.Now;
        return true;
    }, ct);
    public Task<string?> ResolveSourceAsync(string courseId, string documentId, CancellationToken ct = default) => store.ReadAsync(data =>
    {
        var doc = data.Documents.Find(d => d.Id == documentId && d.CourseId == courseId);
        if (doc == null) return null;
        var path = store.SafeFile(doc.StoredName);
        if (!settings.AllowedExtensions.Contains(Path.GetExtension(path).ToLowerInvariant())) return null;
        return File.Exists(path) ? path : null;
    }, ct);
    public Task<IReadOnlyList<Conversation>> ListConversationsAsync(string? courseId = null, CancellationToken ct = default) => store.ReadAsync<IReadOnlyList<Conversation>>(data =>
    {
        var list = data.Conversations.Where(c => courseId == null || c.CourseId == courseId).OrderByDescending(c => c.UpdatedAt).ToList();
        foreach (var c in list) c.CourseName = data.Courses.Find(x => x.Id == c.CourseId)?.Name ?? "Môn học đã xóa";
        return list;
    }, ct);
    public async Task<Conversation> AskAsync(string courseId, string? conversationId, string question, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(question)) throw new InvalidOperationException("Nhập câu hỏi trước khi gửi.");
        if (question.Length > 12000) throw new InvalidOperationException("Câu hỏi tối đa 12.000 ký tự.");
        await Task.Delay(650, ct);
        return await store.ChangeAsync(data =>
        {
            RequireCourse(data, courseId);
            var ready = QuestionScope.Ready(data.Documents, courseId).Where(d => File.Exists(store.SafeFile(d.StoredName))).ToList();
            if (ready.Count == 0) throw new InvalidOperationException("Chưa có tài liệu sẵn sàng. Thêm tài liệu hoặc chờ xử lý.");
            var convo = conversationId == null ? new Conversation { CourseId = courseId, Title = question.Trim()[..Math.Min(90, question.Trim().Length)] } : data.Conversations.Find(c => c.Id == conversationId && c.CourseId == courseId) ?? throw new InvalidOperationException("Cuộc trò chuyện không thuộc môn học này.");
            var lower = question.ToLowerInvariant();
            var doc = ready.Find(d => d.SampleKey == "sql" && (lower.Contains("khóa") || lower.Contains("khoá") || lower.Contains("sql")))
                ?? ready.Find(d => d.SampleKey == "memory" && (lower.Contains("bộ nhớ") || lower.Contains("phân trang") || lower.Contains("lỗi trang")));
            var answer = new ChatMessage { Text = "**Nội dung mẫu**\n\nChưa tìm được căn cứ trong kịch bản mẫu cho câu hỏi này. Tệp bạn thêm chưa được phân tích.\n\n- Với Cơ sở dữ liệu: thử hỏi về khóa chính và khóa ngoại.\n- Với Hệ điều hành: thử hỏi về bộ nhớ ảo." };
            if (doc != null && File.Exists(store.SafeFile(doc.StoredName)))
            {
                var excerpt = doc.SampleKey == "sql" ? DemoSeed.SqlExcerpt : DemoSeed.MemoryExcerpt;
                answer.Text = "**Nội dung mẫu**\n\n" + excerpt + "\n\nĐây là câu trả lời từ nội dung tài liệu mẫu.";
                answer.Sources.Add(new() { DocumentId = doc.Id, Filename = doc.Filename, Location = doc.SampleKey == "sql" ? "1. Khóa và ràng buộc" : "1. Phân trang", Excerpt = excerpt });
            }
            convo.Messages.Add(new() { Role = "user", Text = question.Trim() });
            convo.Messages.Add(answer);
            convo.UpdatedAt = DateTimeOffset.Now;
            if (conversationId == null) data.Conversations.Add(convo);
            return convo;
        }, ct);
    }
    private static Course RequireCourse(DemoData data, string id) => data.Courses.Find(c => c.Id == id) ?? throw new InvalidOperationException("Môn học không còn tồn tại.");
}
